/* HarperLinks Business OS — all dashboard pages except Social (social.js). */
(function () {
  "use strict";
  var HL = window.HL;
  /* Chart series. These used to borrow the status tokens — accent, spark, ok,
     warn — which worked only while those were four different hues. They are
     all one blue now, so the series have their own ramp: --c1..--c4, ordered
     light-dark-light-grey so neighbouring lines never sit at the same depth.
     Read off the stylesheet so the charts can't drift from the app again. */
  var COLORS = (function () {
    var cs = getComputedStyle(document.documentElement);
    var pick = function (name, fallback) {
      return (cs.getPropertyValue(name) || "").trim() || fallback;
    };
    return [
      pick("--c1", "#0B57D0"),
      pick("--c2", "#052C6E"),
      pick("--c3", "#85ABE8"),
      pick("--c4", "#8E9BAD"),
    ];
  })();

  // Line icons for the Home metric cards. Stroked, 24-grid, inheriting
  // currentColor so each card's tone class decides the colour.
  var ICO = {
    user: '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7z"/><path d="M18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    trophy: '<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/><path d="M12 14v3M9 20h6M10 17h4"/></svg>',
  };

  // The autonomy levels, said the way the customer reads them on the card.
  var MODE_WORD = { assisted: "Asks first", supervised: "Routine alone", autonomous: "Full autonomy" };

  /* ================= COMMAND CENTRE (home — open, boxless) ================= */
  var SUG_ICONS = {
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    film: '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/></svg>',
  };

  var EMP_GREETS = {
    social: "Sage here — content's my thing. Posts, videos, the week's plan: say the word.",
    support: "Riley here — I handle customer questions from the knowledge base. Try me.",
    receptionist: "Harper here — bookings and messages. The phone line needs Twilio, but I book perfectly in chat.",
    sales: "Flynn here — leads and follow-ups. Tell me who's interested and I'll work them.",
    web: "Indi here — point me at a website and I'll learn the business or draft new page copy.",
    manager: "Darcy here — I watch the numbers. Ask what needs attention or what's coming up.",
  };

  /* ================= COMMAND CENTRE =================
     Answers four questions without a single click:
       1. What has my AI done?          (the brief + activity)
       2. What is it doing next?        (in flight)
       3. What actually needs me?       (attention)
       4. How is the business tracking? (numbers)
     The framing matters: this page reports what the team DID, rather
     than asking the owner what to do. The owner supervises; the AI works. */
  /* ================= HOME ==================================================
     Two pages behind one route.

     #/overview?emp=<id> is the focus view — one employee, one conversation,
     the original hero. Untouched.

     #/overview is the business dashboard: what happened, what the team is
     doing, what needs you, what's next. Every number on it is read from a
     real stored record. Where a number doesn't exist yet the section says
     so plainly instead of showing a confident zero — a fake metric on the
     first screen is worse than an honest gap.
  ========================================================================= */

  // Sum a window of /api/stats' daily series, so "this week" is derived from
  // real createdAt stamps rather than a stored counter that doesn't exist.
  function sumDays(series, key, from, to) {
    var n = 0;
    for (var i = Math.max(0, series.length - from); i < series.length - to; i++) n += series[i][key] || 0;
    return n;
  }

  // A trend is only shown when there is a real previous period to compare
  // against. No history, no arrow — the alternative is inventing one.
  function trendOf(series, key) {
    if (!series || series.length < 14) return null;
    var now = sumDays(series, key, 7, 0);
    var prev = sumDays(series, key, 14, 7);
    if (!prev && !now) return null;
    // No prior week means there is nothing to compare to, and a comparison
    // badge that can't compare is noise — it rendered as "new this week"
    // directly above a breakdown line already reading "24 new this week".
    // The count is not lost; it is in the breakdown where it belongs.
    if (!prev) return null;
    var pct = Math.round(((now - prev) / prev) * 100);
    if (pct === 0) return { dir: "flat", label: "level with last week" };
    return { dir: pct > 0 ? "up" : "down", label: (pct > 0 ? "+" : "") + pct + "% on last week" };
  }

  function timeAgo(iso) {
    var s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (isNaN(s)) return "";
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 604800) return Math.floor(s / 86400) + "d ago";
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }

  /* Settings tabs other than the profile were built as stacked fields. This
     turns each block into the same row as the profile — label and hint on
     the left, the control on the right — without rewriting each section,
     and keeps doing it as sections redraw themselves (AI Memory reloads). */
  function sfRowify(panel) {
    var pb = panel && panel.querySelector(":scope > .panel-body");
    if (!pb || pb._sf) return;
    pb._sf = true;
    pb.classList.add("sf-card", "sf-auto");
    function row(left, right, extra) {
      var r = HL.el("div", "sf-row" + (extra ? " " + extra : ""));
      var l = HL.el("div", "sf-l"), c = HL.el("div", "sf-c");
      left.forEach(function (e) { if (e) l.appendChild(e); });
      right.forEach(function (e) { if (e) c.appendChild(e); });
      r.appendChild(l); r.appendChild(c);
      return r;
    }
    function run() {
      [].slice.call(pb.children).forEach(function (el) {
        if (el.parentNode !== pb || el.classList.contains("sf-row") || el.classList.contains("sf-bar") || el.classList.contains("sf-sep") || el.classList.contains("sf-row-src")) return;
        var r = null;
        if (el.classList.contains("frow")) {
          [].slice.call(el.children).forEach(function (ch) { pb.insertBefore(ch, el); });
          el.remove(); return run();
        }
        var lab0 = el.querySelector && el.querySelector(":scope > label");
        if (lab0 && !lab0.textContent.trim()) { lab0.remove(); lab0 = null; }
        if ((el.classList.contains("field") || el.classList.contains("rowsf")) && !lab0) {
          // a label-less field (a lone button) belongs with the row above it
          var above = el.previousElementSibling;
          if (above && above.classList.contains("sf-row")) {
            var ac = above.querySelector(".sf-c");
            ac.classList.add("sf-inline");
            [].slice.call(el.children).forEach(function (x) { ac.appendChild(x); });
            el.remove(); return;
          }
        }
        if (el.classList.contains("field") || el.classList.contains("rowsf")) {
          var lab = el.querySelector(":scope > label");
          var hint = el.querySelector(":scope > .rowsf-hint, :scope > .fine, :scope > .hint");
          var rest = [].slice.call(el.children).filter(function (x) { return x !== lab && x !== hint; });
          if (lab) { var t = HL.el("div", "sf-t"); t.appendChild(lab); lab = t; }
          if (hint) { var p = HL.el("p"); p.textContent = hint.textContent; hint = p; }
          r = row([lab, hint], rest, el.classList.contains("rowsf") || el.querySelector("textarea") ? "tall" : "");
        } else if (el.classList.contains("kb-quick")) {
          var qt = el.querySelector(".kb-quick-t"), qb = el.querySelector(".kb-quick-b");
          var lt = HL.el("div", "sf-t"); if (qt) lt.appendChild(HL.el("label", null, qt.textContent));
          var lp = HL.el("p"); if (qb) lp.textContent = qb.textContent;
          r = row([lt, lp], [el.querySelector(".kb-quick-row")], "hl");
        } else if (el.classList.contains("kb-or")) {
          r = HL.el("div", "sf-sep", el.textContent);
        } else if (el.classList.contains("lsub")) {
          var prev = el.previousElementSibling;
          if (prev && prev.classList.contains("sf-row")) { var pp = HL.el("p"); pp.textContent = el.textContent; prev.querySelector(".sf-l").appendChild(pp); el.remove(); return; }
          r = row([], [el.cloneNode(true)]);
        } else if (el.tagName === "BUTTON" && el.classList.contains("btn") && !el.classList.contains("ghost")) {
          var bar = HL.el("div", "sf-bar");
          bar.appendChild(HL.el("span", "sf-bar-t", "All changes saved"));
          pb.insertBefore(bar, el); bar.appendChild(el);
          var key = "sf-" + (panel.dataset.sec || "tab"), saveBtn = el, edits = 0;
          var snap = function () { return [].map.call(pb.querySelectorAll("input,textarea,select"), function (x) { return x.value; }).join("\u0001"); };
          var base = snap();
          var check = function () {
            var dirty = snap() !== base;
            bar.classList.toggle("dirty", dirty);
            bar.querySelector(".sf-bar-t").textContent = dirty ? "Unsaved changes" : "All changes saved";
            if (dirty) HL.unsaved.set(key, { el: pb, save: function () { saveBtn.click(); setTimeout(function () { base = snap(); check(); }, 600); } });
            else HL.unsaved.clear(key);
          };
          pb.addEventListener("input", check); pb.addEventListener("change", check);
          pb.addEventListener("click", function (e) { if (e.target.closest(".rowsf-add,.rowsf-x,[class*=del]")) setTimeout(check, 0); });
          saveBtn.addEventListener("click", function () { setTimeout(function () { base = snap(); check(); }, 600); });
          return;
        } else if (el.tagName === "BUTTON") {
          var bt = HL.el("div", "sf-t"); bt.appendChild(HL.el("label", null, "Who can sign in"));
          var bp = HL.el("p"); bp.textContent = "Invite people, change what they can see, or remove access.";
          r = row([bt, bp], [el.cloneNode(true)]);
          r.querySelector(".sf-c button").addEventListener("click", function () { el.click(); });
          pb.insertBefore(r, el); el.style.display = "none"; el.classList.add("sf-row-src"); return;
        } else {
          el.classList.add("sf-row", "full");
          return;
        }
        if (r) { pb.insertBefore(r, el); if (!r.contains(el)) el.remove(); }
      });
      // keep the save bar last
      var bar = pb.querySelector(":scope > .sf-bar");
      if (bar && bar !== pb.lastElementChild) pb.appendChild(bar);
    }
    run();
    new MutationObserver(function (m) {
      if (m.some(function (x) { return [].some.call(x.addedNodes, function (n) { return n.nodeType === 1 && !n.classList.contains("sf-row") && !n.classList.contains("sf-sep") && !n.classList.contains("sf-bar"); }); })) run();
    }).observe(pb, { childList: true });
  }

  function sectionHead(title, sub, action) {
    var h = HL.el("div", "sec-h");
    var left = HL.el("div", "sec-ht");
    left.appendChild(HL.el("h3", null, title));
    if (sub) left.appendChild(HL.el("p", null, sub));
    h.appendChild(left);
    if (action) h.appendChild(action);
    return h;
  }

  function linkBtn(label, hash) {
    var b = HL.el("button", "sec-link", label);
    b.type = "button";
    b.addEventListener("click", function () { location.hash = hash; });
    return b;
  }

  function skeleton(cls, n) {
    var wrap = HL.el("div", cls);
    for (var i = 0; i < n; i++) wrap.appendChild(HL.el("div", "sk-card"));
    return wrap;
  }

  HL.pages.overview = {
    title: "Home",
    render: function () {
      var q = (location.hash.split("?")[1] || "");
      var emp = (q.match(/emp=([a-z]+)/) || [])[1] || null;
      if (!emp) return renderHome3();
      return Promise.all([HL.api("/api/profile"), HL.api("/api/employees")]).then(function (res) {
        var profile = res[0], emps = res[1];
        var empDef = emp ? emps.find(function (e) { return e.id === emp; }) : null;
        var root = HL.el("div", "cc");

        // The original hero mark, back at its original size — but coloured
        // by the live palette instead of a baked PNG: a blue→violet
        // gradient stroke that follows the theme, with the halo behind it.
        // The real mark, not the simplified 36x36 stand-in that used to be
        // drawn here — see .brandmark in app.css.
        var logo = HL.el("span", "cc-logo");
        logo.setAttribute("aria-hidden", "true");
        logo.innerHTML = '<span class="brandmark big"></span>';
        root.appendChild(logo);

        var hr = new Date().getHours();
        var kick = hr < 12 ? "Good morning" : hr < 17 ? "Good arvo" : "Good evening";
        root.appendChild(HL.el("div", "cc-kicker", kick + " — your AI team is on."));

        var title = HL.el("h2", "cc-title");
        if (empDef) {
          title.innerHTML = "Talk to <span class=\"ttl-name\">" + HL.esc(empDef.name) + "</span>.";
        } else if (profile.configured) {
          title.innerHTML = "What should we get done, <span class=\"ttl-name\">" + HL.esc(profile.name.split(" ")[0]) + "</span>?";
        } else {
          title.innerHTML = "Where should we <span class=\"ttl-name\">start</span>?";
        }
        root.appendChild(title);

        var bench = HL.el("div", "cc-bench");

        if (empDef) {
          var sub = HL.el("p", "cc-sub", EMP_GREETS[empDef.id] || "");
          root.appendChild(sub);
        }

        var chat = HL.buildChat({
          bare: true,
          greet: null,
          employee: emp || undefined,
          bench: bench,
          placeholder: profile.configured ? "Tell your AI team what to do…" : "Paste your website, or just ask…",
          placeholders: profile.configured
            ? ["Tell your AI team what to do…", "Plan next week's content…", "Book Jane in for Tuesday 2pm…", "Script me a TikTok…", "Remind me to chase invoices Friday…"]
            : ["Paste your website, or just ask…", "Write me 5 posts for next week…", "Make me a TikTok video…", "Remind me to call Terry at 9am…"],
          onFirstSend: function () { root.classList.add("engaged"); },
        });

        // chat + composer live in one column so the composer docks at the bottom
        var main = HL.el("div", "cc-main");
        main.appendChild(chat);
        main.appendChild(chat.querySelector(".pbar"));
        root.appendChild(main);

        /* Home is the hero and nothing else: the mark, a greeting, one
           question, one input. The chips, the what's-happening digest and
           the team strip are gone on Stone's call — the team lives on AI
           Team, the digest on Analytics. The one thing kept is the single
           nudge line, because "your posts aren't really publishing" is not
           a thing to hide from a paying customer. */
        root.appendChild(bench);

        /* ---- first-login checklist ----
           Four steps, each ticked by the server from what is actually true
           in the account — never by the UI deciding it happened. While any
           step is open the card sits under the composer; the moment all
           four are done (or they dismiss it) the Home page goes back to
           being only the hero. */
        if (!empDef) HL.api("/api/checklist").then(function (ck) {
          if (ck.dismissed || ck.done >= ck.total) return showNudge();
          var card = HL.el("div", "cc-check");
          var head = HL.el("div", "cc-check-h");
          head.appendChild(HL.el("b", null, "Getting set up"));
          head.appendChild(HL.el("span", null, ck.done + " of " + ck.total + " done"));
          var skip = HL.el("button", "cc-check-skip", "Dismiss");
          skip.addEventListener("click", function () {
            HL.post("/api/checklist/dismiss", {}).then(function () { card.remove(); showNudge(); });
          });
          head.appendChild(skip);
          card.appendChild(head);
          var track = HL.el("div", "cc-check-track");
          track.appendChild(HL.el("i")).style.width = Math.round((ck.done / ck.total) * 100) + "%";
          card.appendChild(track);
          ck.steps.forEach(function (st) {
            var row = HL.el("button", "cc-check-row" + (st.done ? " done" : ""));
            row.type = "button";
            row.innerHTML = '<span class="cc-tick">' + (st.done ? "✓" : "") + "</span>" +
              "<span class='cc-step'><b>" + HL.esc(st.title) + "</b><i>" + HL.esc(st.how) + "</i></span>" +
              (st.done ? "" : '<span class="ct-go">→</span>');
            if (!st.done) row.addEventListener("click", function () {
              if (st.open && HL.onboard) HL.onboard.open(st.open);
              else if (st.chat) chat._send(st.chat);
              else if (st.go) location.hash = st.go;
            });
            card.appendChild(row);
          });
          root.appendChild(card);
        }).catch(showNudge);

        // the one standing nudge, only once the checklist is out of the way
        function showNudge() {
          HL.api("/api/connections").then(function (conn) {
            var nudges = [];
            if (!profile.configured) {
              nudges.push(["Teach the team your business", "Ingest my website"]);
            } else if (conn && (!conn.configured || !conn.platforms.length)) {
              nudges.push(["Socials not connected — posts run as previews", "#/integrations"]);
            }
            if (!nudges.length || empDef) return;
            var bar = HL.el("div", "cc-nudges");
            nudges.forEach(function (n) {
              var b = HL.el("button", "cc-nudge", n[0]);
              b.addEventListener("click", function () {
                if (n[1].charAt(0) === "#") location.hash = n[1].slice(1);
                else chat._send(n[1]);
              });
              bar.appendChild(b);
            });
            root.appendChild(bar);
          }).catch(function () {});
        }

        return root;
      });
    },
  };

  /* ---- Home (Dec 10, Stripe layout) ----
     Stone's brief: plain colours that match the sidebar, laid out like
     Stripe's home, and never a made-up number. Top to bottom: the date, the
     "Your overview" (a 30-day chart of new customers beside Needs you and
     Recent activity), then "Performance" (six 30-day charts). No ask box:
     the floating robot is where you talk to the team.
     Every figure comes from /api/stats or /api/activity; with nothing to
     show, a panel says so instead of drawing something. */
  function renderHome3() {
    var root = HL.el("div", "dash2 home3");
    var col = HL.el("div", "h3-col");
    var top = HL.el("div", "h3-top");
    col.appendChild(top);
    root.appendChild(col);

    // Draw the whole page now, placeholders shaped like the real cards, and
    // fill it in as each answer arrives. Waiting on the profile first meant
    // one plain grey box, then everything jumping in at once.
    (function () {
      var now = new Date();
      var head = HL.el("div", "h3-head");
      var h1 = HL.el("h1", "h3-date", now.toLocaleDateString("en-AU", { weekday: "long" }) + ", ");
      h1.appendChild(HL.el("span", null, now.toLocaleDateString("en-AU", { day: "numeric", month: "long" })));
      head.appendChild(h1);
      top.appendChild(head);

      // Your overview
      var ovSec = strSection("Your overview", null);
      top.appendChild(ovSec);
      HL.api("/api/profile").then(function (profile) {
        if (profile && profile.configured && profile.name) {
          var n = HL.el("span", "h3-fade", profile.name);
          ovSec.appendChild(n);
        }
      }).catch(function () { /* the name is a nicety */ });
      var ov = HL.el("div", "h3-ov");
      var main = HL.el("section", "h3-panel h3-main sk");
      var side = HL.el("div", "h3-side");
      var needs = HL.el("section", "h3-panel h3-small");
      var recent = HL.el("section", "h3-panel h3-small");
      side.appendChild(needs);
      side.appendChild(recent);
      ov.appendChild(main);
      ov.appendChild(side);
      top.appendChild(ov);

      // Performance, with Stripe-style Add / Edit
      var perfHead = strSection("Performance", "Last 30 days");
      var tools = HL.el("div", "h3-tools");
      perfHead.appendChild(tools);
      top.appendChild(perfHead);
      var perf = HL.el("div", "h3-perf");
      for (var i = 0; i < 6; i++) perf.appendChild(HL.el("section", "h3-panel h3-metric sk"));
      top.appendChild(perf);

      // No ask box on Home: the floating robot is where you talk to the team.

      HL.api("/api/stats?days=30").then(function (st) {
        strMain(main, st);
        strNeeds(needs, st);
        strWidgets(perf, tools, st);
      }).catch(function () {
        main.classList.remove("sk"); main.innerHTML = "";
        main.appendChild(HL.el("p", "h3-empty", "Couldn't load your numbers. Refresh to try again."));
        needs.remove(); perfHead.remove(); perf.remove();
      });
      HL.api("/api/activity").then(function (a) { strRecent(recent, a); })
        .catch(function () { recent.remove(); });
    })();
    return root;
  }

  function strSection(title, note) {
    var h = HL.el("div", "h3-sec");
    h.appendChild(HL.el("h2", null, title));
    if (note) h.appendChild(HL.el("span", null, note));
    return h;
  }

  function strSum(series, key) {
    return (series || []).reduce(function (n, d) { return n + (Number(d[key]) || 0); }, 0);
  }

  function strDay(iso) {
    var d = new Date(iso + "T00:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  }

  /* A plain line chart of one daily series. Zero days draw a flat line on
     the floor, which is the truth; nothing is smoothed into a shape. */
  var STR_UNIT = {
    leads: ["new customer", "new customers"], appointments: ["booking", "bookings"],
    published: ["post published", "posts published"], automations: ["automation run", "automations run"],
    scheduled: ["post scheduled", "posts scheduled"],
  };
  function strUnit(key, n) {
    var u = STR_UNIT[key] || ["", ""];
    return n + " " + (n === 1 ? u[0] : u[1]);
  }
  function strLongDay(iso) {
    var d = new Date(iso + "T00:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  }

  /* A plain line chart of one daily series. Zero days draw a flat line on
     the floor, which is the truth; nothing is smoothed into a shape.
     Hovering shows a guide, a dot on the day under the cursor and what
     happened that day. */
  function strChart(series, key, h) {
    var pts = (series || []).map(function (d) { return Number(d[key]) || 0; });
    var w = 600, top = 6, bot = h - 2;
    var max = Math.max.apply(null, pts.concat([1]));
    var n = Math.max(pts.length - 1, 1);
    function yOf(v) { return bot - (v / max) * (bot - top); }
    var line = HL.smoothD(pts.map(function (v, i) { return [(i / n) * w, yOf(v)]; }));
    var wrap = HL.el("div", "h3-chart"), gid = "h3g" + (strChart.n = (strChart.n || 0) + 1);
    wrap.style.height = h + "px";
    wrap.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none">' +
      '<line x1="0" x2="' + w + '" y1="' + bot + '" y2="' + bot + '" class="base" vector-effect="non-scaling-stroke"/>' +
      (pts.length ? '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs>' +
        '<path d="' + line + "L" + w + " " + bot + "L0 " + bot + 'Z" class="ar" fill="url(#' + gid + ')"/>' +
        '<path d="' + line + '" class="ln" vector-effect="non-scaling-stroke"/>' : "") + "</svg>";
    if (pts.length) { var endDot = HL.el("i", "h3-end"); endDot.style.top = (yOf(pts[pts.length - 1]) / h) * 100 + "%"; wrap.appendChild(endDot); }
    if (!pts.length) return wrap;
    var guide = HL.el("i", "h3-guide"), dot = HL.el("i", "h3-dot"), tip = HL.el("div", "h3-tip");
    wrap.appendChild(guide); wrap.appendChild(dot); wrap.appendChild(tip);
    function show(e) {
      var r = wrap.getBoundingClientRect();
      var i = Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * n)));
      var x = (i / n) * 100, y = (yOf(pts[i]) / h) * 100;
      guide.style.left = x + "%";
      dot.style.left = x + "%"; dot.style.top = y + "%";
      tip.innerHTML = "";
      tip.appendChild(HL.el("b", null, strUnit(key, pts[i])));
      tip.appendChild(HL.el("span", null, strLongDay(series[i].day)));
      tip.style.left = x + "%";
      tip.classList.toggle("flip", x > 70);
      tip.classList.toggle("start", x < 18);
      wrap.classList.add("hover");
    }
    wrap.addEventListener("mousemove", show);
    wrap.addEventListener("mouseleave", function () { wrap.classList.remove("hover"); });
    return wrap;
  }

  function strAxis(series) {
    var ax = HL.el("div", "h3-axis");
    if (series && series.length) {
      ax.appendChild(HL.el("span", null, strDay(series[0].day)));
      ax.appendChild(HL.el("span", null, "Today"));
    }
    return ax;
  }

  function strMain(slot, s) {
    slot.classList.remove("sk");
    slot.innerHTML = "";
    var ser = s.series || [], word = String(HL.word("customers", "Customers"));
    var today = ser.length ? Number(ser[ser.length - 1].leads) || 0 : 0;
    var yday = ser.length > 1 ? Number(ser[ser.length - 2].leads) || 0 : 0;
    var nums = HL.el("div", "h3-nums");
    [["New " + word.toLowerCase(), strSum(ser, "leads"), "Last 30 days"],
     ["Today", today, "Yesterday " + yday],
     ["Total " + word.toLowerCase(), s.totals.leads, (s.totals.won || 0) + " won"]].forEach(function (x) {
      var c = HL.el("div", "h3-num");
      c.appendChild(HL.el("span", "l", x[0]));
      c.appendChild(HL.el("b", null, String(x[1])));
      c.appendChild(HL.el("span", "s", x[2]));
      nums.appendChild(c);
    });
    slot.appendChild(nums);
    slot.appendChild(strChart(ser, "leads", 120));
    slot.appendChild(strAxis(ser));
    slot.addEventListener("click", function () {
      strSeriesDrawer(s, "leads", "New " + word.toLowerCase(), "#/crm", word, [
        ["Today", today], ["Yesterday", yday], ["Total " + word.toLowerCase(), s.totals.leads], ["Won", s.totals.won || 0]]);
    });
  }

  function strNeeds(slot, s) {
    var t = s.totals, items = [];
    var many = String(HL.word("customers", "customers")).toLowerCase();
    if (t.leadsNew) items.push({ n: t.leadsNew, text: many + " not contacted yet", go: "#/crm" });
    if (t.drafts) items.push({ n: t.drafts, text: (t.drafts === 1 ? "post" : "posts") + " waiting for your OK", go: "#/social" });
    if (t.postsFailed) items.push({ n: t.postsFailed, text: (t.postsFailed === 1 ? "post" : "posts") + " failed to publish", go: "#/social" });
    if (t.upcoming) items.push({ n: t.upcoming, text: (t.upcoming === 1 ? "booking" : "bookings") + " coming up", go: "#/appointments" });
    slot.innerHTML = "";
    var h = HL.el("div", "h3-ph");
    h.appendChild(HL.el("b", null, "Needs you"));
    slot.appendChild(h);
    slot.classList.add("h3-click");
    slot.onclick = function () { strNeedsDrawer(items); };
    if (!items.length) { slot.appendChild(HL.el("p", "h3-empty", "Nothing is waiting on you.")); return; }
    items.slice(0, 3).forEach(function (it) { slot.appendChild(strNeedRow(it)); });
  }

  function strNeedRow(it) {
    var r = HL.el("button", "h3-row");
    r.type = "button";
    r.appendChild(HL.el("b", null, String(it.n)));
    r.appendChild(HL.el("span", null, it.text));
    r.appendChild(HL.el("em", null, "View"));
    r.addEventListener("click", function (e) {
      // On Home a row opens the Needs-you popup (the box's own click); inside
      // the popup it goes straight to the page.
      if (!r.closest(".h3-drawer")) return;
      e.stopPropagation(); strCloseDrawer(); location.hash = it.go;
    });
    return r;
  }

  function strRecent(slot, rows) {
    var log = Array.isArray(rows) ? rows : (rows && rows.activity) || [];
    var seen = {};
    var groups = groupRuns(log.filter(function (r) { return r && r.message && !LATELY_SKIP[r.type]; })
      .reverse()).filter(function (g) {
        var k = runLabel(g);
        if (seen[k]) return false;
        seen[k] = 1;
        return true;
      });
    var allGroups = groups;
    groups = groups.slice(0, 3);
    slot.innerHTML = "";
    slot.classList.add("h3-click");
    slot.onclick = function () { strRecentDrawer(allGroups); };
    var h = HL.el("div", "h3-ph");
    h.appendChild(HL.el("b", null, "Recent activity"));
    h.appendChild(HL.el("span", "h3-more", "View all"));
    slot.appendChild(h);
    if (!groups.length) { slot.appendChild(HL.el("p", "h3-empty", "Nothing yet. Your team's work shows up here.")); return; }
    groups.forEach(function (g) { slot.appendChild(strActRow(g)); });
  }

  /* Which kind of work each activity is, so the list scans at a glance.
     Each kind belongs to the teammate who does it, in their own colour. */
  var ACT_KIND = {
    customers: { label: "Customers", who: "Flynn", shape: "flame", color: "#F59E0B", types: ["lead", "message", "sms", "whatsapp"] },
    calls: { label: "Calls", who: "Harper", shape: "bean", color: "#3E7BEA", types: ["call"] },
    bookings: { label: "Bookings", who: "Harper", shape: "bean", color: "#3E7BEA", types: ["appointment", "calendar", "cancelled"] },
    social: { label: "Social", who: "Sage", shape: "sprout", color: "#22C55E", types: ["content", "created", "scheduled", "published", "media", "video", "updated", "deleted", "failed"] },
    website: { label: "Website", who: "Indi", shape: "star", color: "#E84393", types: ["website", "wordpress", "ingested", "knowledge"] },
    automations: { label: "Automations", who: "Darcy", shape: "gem", color: "#8B5CF6", types: ["automation", "paused"] },
    setup: { label: "Setup", who: "", shape: "", color: "#8E8E93", types: [] },
  };
  function actKind(type) {
    for (var k in ACT_KIND) if (ACT_KIND[k].types.indexOf(type) >= 0) return ACT_KIND[k];
    return ACT_KIND.setup;
  }
  // Three looks to choose from; ?act=dot | tag | face on the URL hash picks one.
  function actStyle() {
    var m = location.hash.match(/act=(dot|tag|face)/);
    return (m && m[1]) || HL.actStyle || "dot";
  }
  function strActRow(g) {
    var k = actKind(g.type), look = actStyle();
    var r = HL.el("div", "h3-row h3-act look-" + look);
    r.style.setProperty("--k", k.color);
    if (look === "dot") r.appendChild(HL.el("i", "act-dot"));
    if (look === "face") {
      var f = HL.el("span", "act-face");
      if (k.shape && window.HLChars) f.innerHTML = HLChars.svg(k.shape, k.color, "act-ch");
      else f.appendChild(HL.el("i", "act-dot"));
      r.appendChild(f);
    }
    r.appendChild(HL.el("span", "act-txt", runLabel(g)
      .replace(/^(\w+) \([^)]*\) activated$/, "$1 switched on")
      .replace(/^(\w+) \([^)]*\) paused$/, "$1 paused")));
    if (look === "tag") r.appendChild(HL.el("b", "act-tag", k.label));
    r.appendChild(HL.el("em", null, agoLabel(g.at)));
    return r;
  }

  /* ---- the half-page panel a box opens into ----
     Same pattern as the HQ manage panel: slides in from the right over the
     page, which dims and blurs behind it. Esc, the cross or a click on the
     page closes it. Everything inside is the same real data as the box,
     shown in full. */
  var strOpenShade = null;
  function strCloseDrawer() {
    var sh = strOpenShade;
    if (!sh) return;
    strOpenShade = null;
    sh.classList.remove("in");
    document.removeEventListener("keydown", sh._esc);
    setTimeout(function () { sh.remove(); }, 260);
  }
  function strDrawer(title, sub) {
    strCloseDrawer();
    var shade = HL.el("div", "h3-shade");
    var panel = HL.el("aside", "h3-drawer");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", title);
    var head = HL.el("div", "h3-dh");
    var t = HL.el("div", "h3-dt");
    t.appendChild(HL.el("h2", null, title));
    if (sub) t.appendChild(HL.el("span", null, sub));
    head.appendChild(t);
    var x = HL.el("button", "h3-dx", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", strCloseDrawer);
    head.appendChild(x);
    panel.appendChild(head);
    var body = HL.el("div", "h3-db");
    panel.appendChild(body);
    shade.appendChild(panel);
    shade.addEventListener("click", function (e) { if (e.target === shade) strCloseDrawer(); });
    shade._esc = function (e) { if (e.key === "Escape") strCloseDrawer(); };
    document.addEventListener("keydown", shade._esc);
    document.body.appendChild(shade);
    strOpenShade = shade;
    requestAnimationFrame(function () { shade.classList.add("in"); x.focus({ preventScroll: true }); });
    return body;
  }
  function strGo(label, hash) {
    var b = HL.el("button", "h3-btn h3-dgo", label + " →");
    b.type = "button";
    b.addEventListener("click", function () { strCloseDrawer(); location.hash = hash; });
    return b;
  }
  function strFacts(rows) {
    var g = HL.el("div", "h3-facts");
    rows.forEach(function (r) {
      var c = HL.el("div", "h3-fact");
      c.appendChild(HL.el("span", null, r[0]));
      c.appendChild(HL.el("b", null, String(r[1])));
      g.appendChild(c);
    });
    return g;
  }

  function strSeriesDrawer(s, key, title, go, pageName, extra, period) {
    var ser = s.series || [];
    var pts = ser.map(function (d) { return Number(d[key]) || 0; });
    var total = strSum(ser, key);
    var body = strDrawer(title, period || "Last 30 days");
    var hero = HL.el("div", "h3-dhero");
    hero.appendChild(HL.el("b", null, String(total)));
    var tr = trendOf(ser, key);
    if (tr) hero.appendChild(HL.el("span", "h3-tr " + tr.dir, tr.label));
    body.appendChild(hero);
    var box = HL.el("div", "h3-dchart");
    box.appendChild(strChart(ser, key, 200));
    box.appendChild(strAxis(ser));
    body.appendChild(box);
    var busiest = -1, bi = -1, active = 0;
    pts.forEach(function (v, i) { if (v > 0) active++; if (v > busiest) { busiest = v; bi = i; } });
    var facts = [["Average a day", (total / Math.max(pts.length, 1)).toFixed(1).replace(/\.0$/, "")],
      ["Active days", active + " of " + pts.length],
      ["Busiest day", busiest > 0 ? strLongDay(ser[bi].day) + " (" + busiest + ")" : "None yet"]];
    body.appendChild(strFacts((extra || []).concat(facts)));
    body.appendChild(HL.el("h3", "h3-dsub", "Day by day"));
    var days = ser.map(function (d, i) { return [d.day, pts[i]]; }).filter(function (d) { return d[1] > 0; }).reverse();
    if (!days.length) body.appendChild(HL.el("p", "h3-empty", "Nothing in " + (period ? period.toLowerCase().replace(/^last/, "the last") : "the last 30 days") + "."));
    days.forEach(function (d) {
      var r = HL.el("div", "h3-row h3-act");
      r.appendChild(HL.el("span", null, strLongDay(d[0])));
      r.appendChild(HL.el("b", null, strUnit(key, d[1])));
      body.appendChild(r);
    });
    body.appendChild(strGo("Open " + String(pageName).toLowerCase(), go));
  }

  function strTotalDrawer(w, t) {
    var body = strDrawer(w.name, w.note);
    var v = w.total(t);
    var hero = HL.el("div", "h3-dhero");
    hero.appendChild(HL.el("b", null, v == null ? "—" : String(v)));
    body.appendChild(hero);
    body.appendChild(strFacts([["Customers", t.leads || 0], ["Won", t.won || 0], ["Not contacted yet", t.leadsNew || 0],
      ["Posts waiting", t.drafts || 0], ["Calls handled", t.callsHandled || 0], ["Active teammates", t.activeEmployees || 0]]));
    body.appendChild(strGo("Open " + w.name.toLowerCase(), w.go));
  }

  function strNeedsDrawer(items) {
    var body = strDrawer("Needs you", items.length ? items.length + (items.length === 1 ? " thing" : " things") + " waiting" : "All clear");
    if (!items.length) { body.appendChild(HL.el("p", "h3-empty", "Nothing is waiting on you.")); return; }
    items.forEach(function (it) { body.appendChild(strNeedRow(it)); });
  }

  function strRecentDrawer(groups) {
    var body = strDrawer("Recent activity", "What your team has done");
    if (!groups.length) { body.appendChild(HL.el("p", "h3-empty", "Nothing yet. Your team's work shows up here.")); return; }
    groups.slice(0, 40).forEach(function (g) { body.appendChild(strActRow(g)); });
    body.appendChild(strGo("Open analytics", "#/analytics"));
  }

  /* ---- Performance widgets, edited like Stripe's ----
     Edit shows a cross on every widget and lets you drag them into a new
     order; Add lists the widgets not on the page; Done saves. The layout is
     kept per user in localStorage. Every widget reads real numbers: series
     widgets sum the last 30 days and chart them, total widgets show the
     account's current figure and nothing else. */
  var STR_WIDGETS = {
    appointments: { name: "Bookings", series: "appointments", go: "#/appointments" },
    published: { name: "Posts published", series: "published", go: "#/social" },
    automations: { name: "Automations run", series: "automations", go: "#/automations" },
    leads: { name: "New customers", series: "leads", go: "#/crm" },
    tasks: { name: "Jobs done", series: "tasks", go: "#/overview" },
    media: { name: "Pictures & videos made", series: "media", go: "#/social" },
    scheduled: { name: "Posts scheduled", series: "scheduled", go: "#/social" },
    won: { name: "Customers won", total: function (t) { return t.won || 0; }, note: "All time", go: "#/crm" },
    conversion: { name: "Conversion rate", total: function (t) { return t.conversion != null ? t.conversion + "%" : null; }, note: "Customers won out of all", go: "#/crm" },
    drafts: { name: "Posts waiting for you", total: function (t) { return t.drafts || 0; }, note: "Right now", go: "#/social" },
    calls: { name: "Calls handled", total: function (t) { return t.callsHandled || 0; }, note: "All time", go: "#/crm" },
    team: { name: "Active teammates", total: function (t) { return t.activeEmployees || 0; }, note: "Switched on now", go: "#/team" },
  };
  // Six charts by default, every one counted from real records (/api/stats).
  var STR_DEFAULT = ["appointments", "published", "automations", "scheduled", "media", "tasks"];
  var STR_OLD_DEFAULT = ["appointments", "published", "automations"];

  function strKey() {
    return "hl.home.widgets." + ((HL.user && (HL.user.id || HL.user.email)) || "me");
  }
  function strLoad() {
    try {
      var v = JSON.parse(localStorage.getItem(strKey()) || "null");
      // a layout saved before the three new charts existed gets them too
      if (Array.isArray(v) && v.join() === STR_OLD_DEFAULT.join()) return STR_DEFAULT.slice();
      if (Array.isArray(v)) return v.filter(function (k) { return STR_WIDGETS[k]; });
    } catch (e) { /* fall through */ }
    return STR_DEFAULT.slice();
  }
  function strSave(list) {
    try { localStorage.setItem(strKey(), JSON.stringify(list)); } catch (e) { /* private mode */ }
  }

  function strWidgets(grid, tools, s) {
    var list = strLoad(), editing = false, dragFrom = null;
    var ser = s.series || [];

    function btn(label, cls, fn) {
      var b = HL.el("button", "h3-btn" + (cls ? " " + cls : ""), label);
      b.type = "button";
      b.addEventListener("click", fn);
      return b;
    }

    function paintTools() {
      tools.innerHTML = "";
      var add = btn("+ Add", null, function (e) { e.stopPropagation(); openAdd(add); });
      tools.appendChild(add);
      tools.appendChild(editing
        ? btn("Done", "primary", function () { editing = false; strSave(list); paint(); })
        : btn("Edit", null, function () { editing = true; paint(); }));
    }

    function openAdd(anchor) {
      var old = document.querySelector(".h3-addmenu");
      if (old) { old.remove(); return; }
      var menu = HL.el("div", "h3-addmenu");
      var left = Object.keys(STR_WIDGETS).filter(function (k) { return list.indexOf(k) < 0; });
      if (!left.length) menu.appendChild(HL.el("p", "h3-empty", "Every widget is already on your page."));
      left.forEach(function (k) {
        var r = HL.el("button", "h3-addrow", STR_WIDGETS[k].name);
        r.type = "button";
        r.addEventListener("click", function () {
          list.push(k);
          strSave(list);
          menu.remove();
          paint();
        });
        menu.appendChild(r);
      });
      // fixed to the button so the scrolling area can't clip it
      document.body.appendChild(menu);
      var r = anchor.getBoundingClientRect();
      menu.style.top = (r.bottom + 6) + "px";
      menu.style.right = (window.innerWidth - r.right) + "px";
      menu.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 24) + "px";
      setTimeout(function () {
        document.addEventListener("click", function off(e) {
          if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener("click", off); }
        });
      }, 0);
    }

    function card(k, idx) {
      var w = STR_WIDGETS[k];
      var c = HL.el("section", "h3-panel h3-metric");
      var h = HL.el("div", "h3-ph");
      h.appendChild(HL.el("b", null, w.name));
      if (w.series && !editing) {
        var tr = trendOf(ser, w.series);
        if (tr) h.appendChild(HL.el("span", "h3-tr " + tr.dir, tr.label.replace(" on last week", "")));
      }
      if (editing) {
        var x = HL.el("button", "h3-x", "×");
        x.type = "button";
        x.setAttribute("aria-label", "Remove " + w.name);
        x.addEventListener("click", function (e) {
          e.stopPropagation();
          list.splice(idx, 1);
          paint();
        });
        h.appendChild(x);
      }
      c.appendChild(h);
      if (w.series) {
        c.appendChild(HL.el("div", "h3-val", String(strSum(ser, w.series))));
        c.appendChild(strChart(ser, w.series, 56));
        c.appendChild(strAxis(ser));
      } else {
        var v = w.total(s.totals);
        c.appendChild(HL.el("div", "h3-val", v == null ? "—" : String(v)));
        c.appendChild(HL.el("span", "h3-note", w.note));
      }
      if (editing) {
        c.draggable = true;
        c.classList.add("editing");
        c.addEventListener("dragstart", function (e) { dragFrom = idx; c.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
        c.addEventListener("dragend", function () { c.classList.remove("dragging"); });
        c.addEventListener("dragover", function (e) { e.preventDefault(); c.classList.add("over"); });
        c.addEventListener("dragleave", function () { c.classList.remove("over"); });
        c.addEventListener("drop", function (e) {
          e.preventDefault();
          if (dragFrom == null || dragFrom === idx) return;
          var moved = list.splice(dragFrom, 1)[0];
          list.splice(idx, 0, moved);
          dragFrom = null;
          paint();
        });
      } else {
        c.addEventListener("click", function () {
          if (w.series) strSeriesDrawer(s, w.series, w.name, w.go, w.name);
          else strTotalDrawer(w, s.totals);
        });
      }
      return c;
    }

    function paint() {
      paintTools();
      grid.innerHTML = "";
      grid.classList.toggle("editing", editing);
      list.forEach(function (k, i) { grid.appendChild(card(k, i)); });
      if (!list.length) {
        var empty = HL.el("div", "h3-panel h3-none");
        empty.appendChild(HL.el("p", "h3-empty", "No widgets. Use + Add to put some back."));
        grid.appendChild(empty);
      }
    }
    paint();
  }

  /* ---- the business dashboard ----
     Two columns. The left is the conversation — greeting at the top, composer
     docked at the bottom, because that's the one control the owner reaches for
     every time. The right is the read-only rail: what the numbers are, and
     what's waiting on them.

     The moment the owner sends anything, the rail slides out and the left
     column takes the full width to show the work. Reading and working are
     two different modes, so the page only ever shows one of them. */
  function renderDashboard() {
    var root = HL.el("div", "dash2");

    var left = HL.el("div", "d2-left");
    var right = HL.el("div", "d2-right");
    root.appendChild(left);
    root.appendChild(right);

    // Paint the shell immediately and fill each slot as its data lands, so a
    // slow endpoint can't hold the whole page blank.
    // Setup sits above the numbers because on day one it's the only thing on
    // this rail that's worth doing; it removes itself once it's finished.
    /* The setup checklist used to open this rail. It is on the assistant
       now — Stone's call, and the right one: it is the only thing on Home
       that stops being relevant after week one, and the robot is already
       the thing that explains the product to you. */

    var metricSlot = HL.el("section", "d2-sec");
    metricSlot.appendChild(sectionHead("Business overview", "Last 30 days."));
    metricSlot.appendChild(skeleton("metric-grid", 4));
    right.appendChild(metricSlot);

    var attnSlot = HL.el("section", "d2-sec");
    right.appendChild(attnSlot);

    /* The team strip used to sit under the composer. It is gone from Home:
       there is a whole AI Team page and a Team health page, and repeating
       six faces here cost the composer the room it wanted. Home asks the
       team to do something; the other two pages are where you look at them. */

    /* The last few things that actually happened. "What has my team been
       doing" is the question the rest of the page doesn't answer — the rail
       says what needs YOU, the numbers say how the month is going, and
       neither says what anyone did on Tuesday. Straight off the activity
       log, so there is nothing to keep in sync.

       It goes on the RIGHT rail, not under the composer where the dead space
       was. The left column is deliberately height-locked — .dash2 is
       height:100% so the composer lands on the floor of the viewport — and
       .d2-chat is the only item in it that can shrink. Putting this on the
       left pushed past the available height, collapsed .d2-chat to zero and
       floated the composer on top of the team heading. The rail already
       carries its own scroll for exactly this reason. */
    var latelySlot = HL.el("section", "d2-sec d2-lately");
    right.appendChild(latelySlot);

    return HL.api("/api/profile").then(function (profile) {
      buildHero(left, profile, root);

      HL.api("/api/stats?days=30")
        .then(function (s) {
          buildMetrics(metricSlot, s);
          buildAttention(attnSlot, s);
          buildToday(left, s);
        })
        .catch(function () {
          failSection(metricSlot, "Business overview", "Couldn't load your numbers.");
          attnSlot.remove();
        });

      HL.api("/api/activity")
        .then(function (a) { buildLately(latelySlot, a); })
        .catch(function () { latelySlot.remove(); });

      return root;
    });
  }

  /* The three things that are true about today, above the composer. Every
     number is a stored count; a figure with nothing behind it is left out
     rather than shown as a zero. */
  function buildToday(left, s) {
    var t = s.totals, ser = s.series;
    /* Every label names the thing it counts. "24 new this week" was the
       whole pill — new WHAT — and Stone said outright he didn't know what
       the button was. The customer word comes from the trade, so a plumber
       sees jobs and a clinic sees patients. */
    // HL.word returns the display form ("Customers"), which reads wrong in
    // the middle of a sentence — "24 new Customers this week".
    var lower = function (w) { return String(w).toLowerCase(); };
    var one = lower(HL.word("customer", "customer"));
    var many = lower(HL.word("customers", "customers"));
    var newLeads = sumDays(ser, "leads", 7, 0);
    var items = [
      { k: "upcoming", n: t.upcoming, go: "#/appointments",
        label: (t.upcoming === 1 ? "booking" : "bookings") + " coming up" },
      { k: "scheduled", n: t.postsScheduled, go: "#/social",
        label: (t.postsScheduled === 1 ? "post" : "posts") + " scheduled" },
      { k: "new", n: newLeads, go: "#/crm",
        label: "new " + (newLeads === 1 ? one : many) + " this week" },
    ].filter(function (i) { return i.n; });
    if (!items.length) return;

    var row = HL.el("div", "today");
    items.forEach(function (i) {
      var c = HL.el("button", "today-cell " + i.k);
      c.type = "button";
      c.appendChild(HL.el("b", null, String(i.n)));
      c.appendChild(HL.el("span", null, i.label));
      // say where it goes, so it reads as a link rather than a statistic
      c.title = "Open " + i.go.replace("#/", "");
      c.addEventListener("click", function () { location.hash = i.go; });
      row.appendChild(c);
    });
    // above the composer, below the greeting
    var chat = left.querySelector(".d2-chat");
    left.insertBefore(row, chat);
  }

  /* ---- lately ----
     The last handful of things that happened, from the activity log. Only
     entries a person would recognise as work: the log also carries system
     noise (backups, auth) which is true but is not what the owner means by
     "what's been happening". */
  var LATELY_SKIP = { system: 1, auth: 1, budget: 1 };

  function agoLabel(iso) {
    var then = Date.parse(iso);
    if (!then) return "";
    var mins = Math.round((Date.now() - then) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    var days = Math.round(hrs / 24);
    if (days === 1) return "yesterday";
    if (days < 7) return days + " days ago";
    return new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }

  /* Work arrives in bursts — an import drops 24 leads, a week's content
     publishes in one run — and six rows of "New lead captured: <name>" is
     six rows saying one thing. Consecutive entries of the same type collapse
     into one line with a count, so the feed shows six EVENTS rather than the
     last six rows. The names aren't lost; they're on the page the line
     points at. */
  function groupRuns(rows) {
    var out = [];
    rows.forEach(function (r) {
      var last = out[out.length - 1];
      if (last && last.type === r.type) { last.n++; return; }
      out.push({ type: r.type, at: r.at, message: r.message, n: 1 });
    });
    return out;
  }

  /* "New lead captured: Mia Fletcher" x6 reads better as "6 new leads
     captured". Falls back to the raw message plus a count for any type
     without a phrase, so a new activity type degrades rather than breaks. */
  var RUN_PHRASE = {
    lead: function (n) { return n + " new " + (n === 1 ? "lead" : "leads") + " captured"; },
    appointment: function (n) { return n + " " + (n === 1 ? "appointment" : "appointments") + " booked"; },
    published: function (n) { return n + " " + (n === 1 ? "post" : "posts") + " published"; },
    scheduled: function (n) { return n + " " + (n === 1 ? "post" : "posts") + " scheduled"; },
    content: function (n) { return n + " " + (n === 1 ? "post" : "posts") + " written"; },
    employee: function (n) { return n + " team " + (n === 1 ? "change" : "changes"); },
  };

  function runLabel(g) {
    if (g.n === 1) return g.message;
    var phrase = RUN_PHRASE[g.type];
    return phrase ? phrase(g.n) : g.message + " (+" + (g.n - 1) + " more)";
  }

  function buildLately(slot, rows) {
    var log = Array.isArray(rows) ? rows : (rows && rows.activity) || [];
    var recent = log
      .filter(function (r) { return r && r.message && !LATELY_SKIP[r.type]; })
      .reverse();                       // newest first, then group downwards
    var groups = groupRuns(recent).slice(0, 6);
    // An empty feed is a real state on day one; removing the section beats
    // an empty box with a heading over it.
    if (!groups.length) { slot.remove(); return; }

    slot.innerHTML = "";
    slot.appendChild(sectionHead("Lately", "The last few things your team did.",
      linkBtn("All activity →", "#/analytics")));

    var list = HL.el("ul", "lately");
    groups.forEach(function (g) {
      var li = HL.el("li", "lat");
      li.appendChild(HL.el("span", "lat-dot " + (g.type || "")));
      var body = HL.el("span", "lat-b");
      body.appendChild(HL.el("b", null, runLabel(g)));
      body.appendChild(HL.el("span", null, agoLabel(g.at)));
      li.appendChild(body);
      list.appendChild(li);
    });
    slot.appendChild(list);
  }

  /* The workforce, compact. Face, name, and a dot that means what it says. */
  function buildTeamStrip(slot, emps) {
    slot.innerHTML = "";
    var on = emps.filter(function (e) { return e.enabled; }).length;
    slot.appendChild(sectionHead("Your AI team", on + " of " + emps.length + " on duty",
      linkBtn("Manage \u2192", "#/employees")));
    var grid = HL.el("div", "tstrip");
    emps.forEach(function (e) {
      var c = HL.el("button", "tsm");
      c.type = "button";
      c.dataset.state = e.enabled ? "on" : e.ready ? "off" : "wait";
      var face = HL.el("span", "tsm-face");
      face.innerHTML = HL.botFace ? HL.botFace(e.id) : "";
      c.appendChild(face);
      c.appendChild(HL.el("b", null, e.name));
      c.appendChild(HL.el("i", null, e.enabled ? "On duty" : e.ready ? "Paused" : "Setup"));
      c.title = e.role;
      c.addEventListener("click", function () { location.hash = "#/employee?emp=" + e.id; });
      grid.appendChild(c);
    });
    slot.appendChild(grid);

  }

  function failSection(slot, title, msg) {
    slot.innerHTML = "";
    slot.appendChild(sectionHead(title));
    var box = HL.el("div", "sec-fail");
    box.appendChild(HL.el("p", null, msg));
    var retry = HL.el("button", "btn ghost sm", "Try again");
    retry.addEventListener("click", HL.navigate);
    box.appendChild(retry);
    slot.appendChild(box);
  }

  /* ---- hero: the greeting sits above, the composer docks at the bottom ---- */
  function buildHero(wrap, profile, root) {
    var hr = new Date().getHours();
    var kick = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
    // Greet the person, not the business — profile.name is the company, so
    // using it here said "Good afternoon, Harper" to a man called Stone.
    var who = HL.user && HL.user.name ? HL.user.name.split(" ")[0] : null;

    var txt = HL.el("div", "d2-greet");
    var h = HL.el("h2");
    h.appendChild(document.createTextNode(kick + (who ? ", " : "")));
    // the name takes the gradient, so the sentence has one bright word in it
    if (who) h.appendChild(HL.el("span", "g-name", who));
    h.appendChild(document.createTextNode("."));
    txt.appendChild(h);
    txt.appendChild(HL.el("p", null, profile.configured && profile.name
      ? profile.name
      : "Tell me about your business and the team can start working."));
    wrap.appendChild(txt);

    /* The duty pill used to sit here. The team strip below the composer now
       says "4 of 6 on duty" AND shows which four are on, so keeping the pill
       meant printing the same sentence twice on one screen. */

    // The command bar is the existing chat, unchanged — same thread, same
    // streaming, same tool steps. Only the frame around it is new.
    var chat = HL.buildChat({
      bare: true,
      greet: null,
      placeholder: "Ask your AI team anything or assign a task…",
      placeholders: profile.configured
        ? ["Ask your AI team anything or assign a task…", "Plan next week's content…",
           "Book Jane in for Tuesday 2pm…", "Remind me to chase invoices Friday…"]
        : ["Paste your website, or just ask…", "Write me 5 posts for next week…"],
      // Sending switches the page into working mode: the stat rail slides out
      // and this column takes the full width to show the work.
      onFirstSend: function () { root.classList.add("engaged"); },
    });

    // chat transcript above, composer under it, so the composer stays docked
    // at the bottom of the column in both modes.
    var col = HL.el("div", "d2-chat");
    col.appendChild(chat);
    col.appendChild(chat.querySelector(".pbar"));
    wrap.appendChild(col);
  }

  /* ---- four metric cards ---- */
  function metricCard(opt) {
    var c = HL.el("button", "metric" + (opt.go ? " go" : "") + " t-" + opt.tone);
    c.type = "button";
    var top = HL.el("div", "m-top");
    top.innerHTML = '<span class="m-ico ' + opt.tone + '">' + opt.icon + "</span>";
    top.appendChild(HL.el("span", "m-label", opt.label));
    c.appendChild(top);

    var v = HL.el("div", "m-val");
    v.appendChild(HL.el("b", null, String(opt.value)));
    if (opt.trend) {
      var t = HL.el("span", "m-trend " + opt.trend.dir, opt.trend.label);
      v.appendChild(t);
    }
    c.appendChild(v);

    var foot = HL.el("div", "m-foot");
    (opt.parts || []).forEach(function (p) {
      if (p.value == null) return;
      var s = HL.el("span", "m-part" + (p.tone ? " " + p.tone : ""));
      s.appendChild(HL.el("b", null, String(p.value)));
      s.appendChild(document.createTextNode(" " + p.label));
      foot.appendChild(s);
    });
    /* `empty` describes the METRIC being empty, not the breakdown being
       empty, and conflating the two put "Nothing published yet" directly
       under a headline of 8 — eight posts, all of them published, so none
       left scheduled, awaiting or failed and every part suppressed. A card
       that contradicts its own number in the next line is worse than a card
       with a blank line, and it was on the first screen of the product.

       So: the fallback only speaks when the headline really is nothing. A
       card with a real number and no breakdown left to give says what the
       number means instead. */
    if (!foot.children.length) {
      var blank = opt.value === 0 || opt.value === "0" || opt.value === "—" || opt.value == null;
      foot.appendChild(HL.el("span", "m-part dim",
        blank ? (opt.empty || "Nothing yet") : (opt.whenAll || "")));
    }
    c.appendChild(foot);

    if (opt.go) c.addEventListener("click", function () { location.hash = opt.go; });
    return c;
  }

  /* Four cards, each one a stored count. Revenue, reach, followers and
     website traffic are deliberately absent: nothing in the product records
     them, and a confident zero on the first screen is worse than a gap. */
  function buildMetrics(slot, s) {
    slot.innerHTML = "";
    slot.appendChild(sectionHead("Business overview", "Last 30 days."));
    var grid = HL.el("div", "metric-grid");
    var t = s.totals, ser = s.series;

    grid.appendChild(metricCard({
      label: "Customers", tone: "amber", icon: ICO.user, value: t.leads,
      trend: trendOf(ser, "leads"), go: "#/crm",
      empty: "No customers yet", whenAll: "All contacted",
      parts: [
        { value: sumDays(ser, "leads", 7, 0) || null, label: "new this week" },
        { value: t.leadsNew || null, label: "not contacted", tone: t.leadsNew ? "warn" : "" },
      ],
    }));

    grid.appendChild(metricCard({
      label: "Bookings", tone: "blue", icon: ICO.cal, value: t.appointments,
      trend: trendOf(ser, "appointments"), go: "#/appointments",
      empty: "No bookings yet", whenAll: "All done — none still to come",
      parts: [{ value: t.upcoming || null, label: "still to come" }],
    }));

    // Every state here is a stored status, and a failure carries its reason.
    // Nothing is inferred.
    grid.appendChild(metricCard({
      label: "Published", tone: "green", icon: ICO.spark, value: t.postsPublished,
      trend: trendOf(ser, "published"), go: "#/social",
      empty: "Nothing published yet", whenAll: "All out — nothing queued or waiting",
      parts: [
        { value: t.postsScheduled || null, label: "scheduled" },
        { value: t.drafts || null, label: "awaiting you", tone: t.drafts ? "warn" : "" },
        { value: t.postsFailed || null, label: "failed", tone: t.postsFailed ? "bad" : "" },
      ],
    }));

    // Won over total, straight off the lead statuses. Shown as a dash rather
    // than 0% until there's a customer to divide by.
    grid.appendChild(metricCard({
      label: "Converted", tone: "violet", icon: ICO.trophy,
      value: t.conversion != null ? t.conversion + "%" : "—",
      go: "#/crm", empty: "No customers to convert yet", whenAll: "Every enquiry closed",
      parts: [
        { value: t.won || null, label: "won" },
        { value: t.leads ? t.leads - t.won : null, label: "still open" },
      ],
    }));

    slot.appendChild(grid);

    /* A chart under the four numbers. The cards say where the month ended;
       this says how it got there, which is the question the numbers always
       raise and never answer.

       Customers and bookings on one axis because they are the same story —
       an enquiry arriving and an enquiry turning into a job — and because
       two lines is the most this column's width can carry legibly.

       Drawn only when there is something to draw. An axis with a flat zero
       line along the bottom looks like a broken chart rather than a quiet
       month, so an empty period says so in words instead. */
    var chartWrap = HL.el("section", "d2-chart");
    var moved = (s.series || []).reduce(function (n, d) {
      return n + (Number(d.leads) || 0) + (Number(d.appointments) || 0);
    }, 0);
    chartWrap.appendChild(sectionHead("Enquiries and bookings",
      "Per day, over the last 30."));
    if (moved > 0) {
      chartWrap.appendChild(HL.lineChart(s.series, ["leads", "appointments"],
        ["#E8930A", "#3E7BEA"]));
      chartWrap.appendChild(HL.legend([HL.word("customers", "Customers"), "Bookings"],
        ["#E8930A", "#3E7BEA"]));
    } else {
      chartWrap.appendChild(HL.el("p", "d2-chart-empty",
        "Nothing came in over the last 30 days, so there is no line to draw yet. "
        + "This fills in on its own as enquiries arrive and get booked."));
    }
    slot.appendChild(chartWrap);
  }

  /* ---- needs your attention ---- */
  function buildAttention(slot, s) {
    slot.innerHTML = "";
    var t = s.totals;
    var items = [];
    if (t.drafts) items.push({
      tone: "warn", icon: ICO.spark, who: "Sage",
      title: t.drafts + " post" + (t.drafts > 1 ? "s" : "") + " waiting for your approval",
      note: "Written and ready — they won't go out until you say so.",
      cta: "Review", go: "#/social",
    });
    if (t.postsFailed) items.push({
      tone: "bad", icon: ICO.alert, who: "Sage",
      title: t.postsFailed + " post" + (t.postsFailed > 1 ? "s" : "") + " failed to publish",
      note: "Each one records why it failed.",
      cta: "See why", go: "#/social",
    });
    if (t.leadsNew) items.push({
      tone: "warn", icon: ICO.user, who: "Flynn",
      title: t.leadsNew + " customer" + (t.leadsNew > 1 ? "s have" : " has") + " not been contacted",
      note: "They're sitting at the top of your pipeline.",
      cta: "Open", go: "#/crm",
    });

    slot.appendChild(sectionHead("Needs you",
      items.length ? "Nothing here moves without you." : null));

    if (!items.length) {
      var ok = HL.el("div", "attn-clear");
      ok.innerHTML = '<span class="ac-tick">✓</span>';
      ok.appendChild(HL.el("b", null, "You're all caught up."));
      ok.appendChild(HL.el("p", null, "Nothing is waiting on you right now."));
      slot.appendChild(ok);
      return;
    }

    // Each row is the whole target — a rail this narrow doesn't have room for
    // a separate button, and the row already says where it goes.
    var list = HL.el("div", "attn-list");
    items.forEach(function (it) {
      var row = HL.el("button", "attn " + it.tone);
      row.type = "button";
      row.innerHTML = '<span class="attn-ico">' + it.icon + "</span>";
      var body = HL.el("div", "attn-body");
      body.appendChild(HL.el("b", null, it.title));
      body.appendChild(HL.el("p", null, it.note));
      row.appendChild(body);
      row.appendChild(HL.el("span", "attn-go", "→"));
      row.title = it.cta;
      row.addEventListener("click", function () { location.hash = it.go; });
      list.appendChild(row);
    });
    slot.appendChild(list);
  }

  /* ---- setup checklist, smaller and collapsible ---- */
  /* Exposed because the setup checklist now lives on the floating assistant
     rather than on Home's rail. Same builder, different home — the markup
     and the dismiss call are unchanged. */
  HL.buildSetup = buildSetup;

  function buildSetup(slot, ck) {
    if (!ck || ck.dismissed || ck.done >= ck.total) return;
    var card = HL.el("div", "setup");
    var head = HL.el("button", "setup-h");
    head.type = "button";
    head.innerHTML = '<span class="setup-ring" style="--p:' +
      Math.round((ck.done / ck.total) * 100) + '%"><i>' + ck.done + "/" + ck.total + "</i></span>";
    var ht = HL.el("div", "setup-ht");
    ht.appendChild(HL.el("b", null, "Complete your setup"));
    var nextUp = ck.steps.filter(function (x) { return !x.done; })[0];
    ht.appendChild(HL.el("span", null, nextUp ? "Next: " + nextUp.title + " — tap and I'll walk you through it"
      : (ck.total - ck.done) + " steps to go"));
    head.appendChild(ht);
    head.appendChild(HL.el("span", "setup-chev", "⌄"));
    card.appendChild(head);

    /* A step is a button: it takes you to the right page and the assistant
       walks you through it there, one click at a time. */
    /* The walkthrough for each step: the exact things to click on that page,
       pointed at one by one. Posts are the one step the AI does for you. */
    var TOURS = {
      learn: [
        { label: "Business name", say: "Type your business name, the way customers know it." },
        { label: "Industry", say: "What you do, e.g. plumber, florist or cafe." },
        { label: "Business phone", say: "The number customers should call." },
        { label: "Area you serve", say: "Your suburb, city or region." },
        { label: "Products and services", say: "List what you sell, with commas between them." },
        { label: "Timezone", say: "Pick your local time, so bookings and posts land at the right hour." },
        { label: "How you sound", say: "One line on your voice, e.g. friendly and down-to-earth." },
        { label: "Save changes", say: "Press Save changes. Your AI team learns it straight away." },
      ],
      website: [
        { label: "Link & learn", say: "Already have a website? Paste its address in the box, then press Link & learn." },
        { label: "Build it now", say: "No website yet? Press Build it now and your team writes one in about a minute. Nothing goes live until you publish." },
      ],
      socials: [
        { label: "Where your content goes", say: "Each platform has its own row. Press Connect on the one you post to most, then approve on that platform's own screen." },
      ],
    };
    function guide(st) {
      if (st.open && HL.onboard) { HL.onboard.open(st.open); return; }
      HL.setupFolded = true;   // stays folded when the page change rebuilds it
      card.classList.add("shut");
      var steps = TOURS[st.id];
      if (steps && HL.tour) {
        if (st.go) location.hash = st.go;
        setTimeout(function () { HL.tour(steps); }, st.go ? 450 : 0);
        return;
      }
      if (st.go) location.hash = st.go;
      var ask = st.chat ? st.chat : "Walk me through: " + st.title;
      var extra = st.chat ? null : "I'm on that page now. Tell me exactly what to click and fill in, in plain words, one step at a time. The page really looks like this: " + (st.guide || st.how);
      if (HL.askAssistant) setTimeout(function () { HL.askAssistant(ask, extra); }, st.go ? 350 : 0);
    }
    var next = ck.steps.filter(function (x) { return !x.done; })[0];

    var body = HL.el("div", "setup-body");
    ck.steps.forEach(function (st) {
      var row = HL.el("button", "setup-row" + (st.done ? " done" : ""));
      row.type = "button";
      row.innerHTML = '<span class="setup-tick">' + (st.done ? "✓" : "") + "</span>";
      var t = HL.el("span", "setup-step");
      t.appendChild(HL.el("b", null, st.title));
      t.appendChild(HL.el("i", null, st.how));
      row.appendChild(t);
      if (!st.done) row.appendChild(HL.el("span", "setup-go", "→"));
      if (!st.done) row.addEventListener("click", function () { guide(st); });
      body.appendChild(row);
    });

    var foot = HL.el("div", "setup-foot");
    var skip = HL.el("button", "setup-skip", "Dismiss");
    skip.addEventListener("click", function () {
      HL.post("/api/checklist/dismiss", {}).then(function () { card.remove(); });
    });
    foot.appendChild(skip);
    body.appendChild(foot);
    card.appendChild(body);

    // Collapsed once they're underway — an open checklist is useful on day
    // one and clutter by day three. The header still shows the progress, so
    // nothing is hidden, just folded.
    if (ck.done > 0 || HL.setupFolded) card.classList.add("shut");
    // The header starts the next step; the chevron just opens the list.
    head.addEventListener("click", function (e) {
      if (e.target.closest(".setup-chev") || !next) { card.classList.toggle("shut"); return; }
      guide(next);
    });
    head.title = next ? "Next: " + next.title : "";
    slot.appendChild(card);
  }

  /* ================= AI EMPLOYEES — boxless roster ================= */
  /* ================= AI TEAM — the workforce ==============================
     The three autonomy levels, in the owner's language. These descriptions
     are not decoration: src/guard.js enforces exactly this ceiling before
     any tool runs, so what it says here is what actually happens.
  ========================================================================= */
  var LEVELS = [
    { id: "assisted", name: "Assisted",
      blurb: "Prepares the work and asks you before taking action.",
      detail: "Drafts content, writes replies and gets everything ready — but won't schedule, book or publish without you." },
    { id: "supervised", name: "Supervised",
      blurb: "Handles routine work alone, checks with you on the big calls.",
      detail: "Can schedule posts and take bookings on its own. Still asks before anything irreversible, like publishing your website." },
    { id: "autonomous", name: "Autonomous",
      blurb: "Gets on with its job within the permissions it has.",
      detail: "Acts without asking each time. It still cannot do anything outside the abilities listed below — autonomy widens the gate, it doesn't remove it." },
  ];

  // Which activity-log types belong to which employee. The log has no
  // employee field — attribution lives inside the sentence — so this is a
  // mapping by subject, and the page says as much rather than implying the
  // records are stamped with a name.
  var EMP_ACTIVITY = {
    social: ["published", "scheduled", "content", "failed", "paused", "cancelled", "media", "updated"],
    support: ["message", "whatsapp", "sms"],
    receptionist: ["appointment", "calendar", "call"],
    sales: ["lead"],
    web: ["website", "ingested", "wordpress"],
    manager: ["research", "budget", "automation", "task", "employee", "knowledge", "memory"],
  };

  function statusOf(e) {
    if (!e.ready) return { cls: "wait", label: "Setup needed" };
    if (!e.enabled) return { cls: "off", label: "Paused" };
    // Switched on but outside their hours. Saying "On duty" here would be a
    // lie the guard would then contradict, so the card says what's true.
    if (e.onDuty === false) return { cls: "rest", label: "Off shift" };
    return { cls: "ok", label: "On duty" };
  }

  /* ---- reading workflows as an employee's work -------------------------
     `staff` is the engine's own map of which step runs as which employee,
     served by /api/workflow-options. Everything below is derived from it and
     from the run history the engine actually writes — there is no
     per-employee workflow record to read, and inventing one would put a
     confident number on the page that nothing backs. */

  function staffOf(actionType, staff) {
    return (staff || {})[String(actionType || "").split(":")[0]] || null;
  }

  // The steps in this workflow that run as this employee.
  function stepsFor(wf, empId, staff) {
    return (wf.actions || []).filter(function (a) { return staffOf(a.type, staff) === empId; });
  }

  function workflowsFor(empId, workflows, staff) {
    return (workflows || []).filter(function (w) { return stepsFor(w, empId, staff).length > 0; });
  }

  // Steps this employee actually performed in the last `days` days. Counts
  // results, not runs: one run of a two-step workflow is two pieces of work,
  // and a step that failed is not a step that happened.
  function runStats(empId, workflows, staff, days) {
    var since = Date.now() - days * 86400e3;
    var ok = 0, failed = 0;
    (workflows || []).forEach(function (w) {
      (w.runs || []).forEach(function (r) {
        if (new Date(r.at).getTime() < since) return;
        (r.results || []).forEach(function (s) {
          if (staffOf(s.action, staff) !== empId) return;
          if (s.ok) ok++; else failed++;
        });
      });
    });
    return { ok: ok, failed: failed, total: ok + failed };
  }

  // Does any automation step at all run as this employee? Four of the six
  // have none in this build, and a "0" would read as "ran nothing this week"
  // rather than "this doesn't apply to them".
  function isStaffed(empId, staff) {
    for (var k in staff) if (staff[k] === empId) return true;
    return false;
  }

  /* The autonomy selector: three real choices, each explained, saving to the
     backend and confirming. Replaces a dropdown whose labels described
     behaviour that didn't exist. */
  function autonomyPicker(e, onSaved) {
    var wrap = HL.el("div", "auto-pick");
    LEVELS.forEach(function (lv) {
      var b = HL.el("button", "auto-opt" + (e.mode === lv.id ? " on" : ""));
      b.type = "button";
      b.disabled = !e.enabled;
      var head = HL.el("div", "ao-h");
      head.appendChild(HL.el("b", null, lv.name));
      head.appendChild(HL.el("span", "ao-tick", "✓"));
      b.appendChild(head);
      b.appendChild(HL.el("p", null, lv.blurb));
      b.addEventListener("click", function () {
        if (e.mode === lv.id) return;
        var prev = e.mode;
        e.mode = lv.id;
        Array.prototype.forEach.call(wrap.children, function (c) { c.classList.remove("on"); });
        b.classList.add("on");
        HL.post("/api/employees/" + e.id, { mode: lv.id }, "PATCH")
          .then(function () {
            HL.toast(e.name + " is now " + lv.name.toLowerCase() + " — " + lv.blurb.toLowerCase());
            if (onSaved) onSaved(lv.id);
          })
          .catch(function (err) {
            // put it back: the control must never show a setting the server
            // didn't accept
            e.mode = prev;
            Array.prototype.forEach.call(wrap.children, function (c) { c.classList.remove("on"); });
            var old = wrap.querySelector('[data-lv="' + prev + '"]');
            if (old) old.classList.add("on");
            HL.toast(err.message || "Couldn't save that", true);
          });
      });
      b.dataset.lv = lv.id;
      wrap.appendChild(b);
    });
    return wrap;
  }

  /* ================= THE TEAM ===============================================
     The same board Team health draws — Harper on top wearing the crown, then
     two, then three, joined by wires — because one product should not have
     two ways of drawing the same six people. This was the Team health
     page's board; that page is gone and this one took it over, keeping its
     five checks inside the sheet a card opens into.

     Clicking a card expands it into a full-screen sheet rather than
     navigating. The controls that belong to one employee are the ones in
     that sheet; the full workspace and the hours editor are a click further
     on, from inside it.
  ========================================================================= */

  /* Same shape as the health board, so the two pages line up. */
  var TEAM_TREE = [
    ["receptionist"],
    ["manager", "social"],
    ["sales", "support", "web"],
  ];

  // The wires between rows, inherited from the Team health board this
  // page absorbed.
  function teamBranch(from, to) {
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

  // "working" / "paused" / "setup" — the same three words the health board
  // uses for its card state, so a card means the same thing on both pages.
  function teamState(e) {
    if (!e.ready) return "setup";
    if (!e.enabled) return "paused";
    return e.onDuty === false ? "resting" : "working";
  }

  /* ---- the sheet a card opens into ----
     Grows out of the card it came from: the sheet is built at its final
     size, then transformed back onto the card's rectangle for one frame so
     the transition to identity reads as the card expanding. Users who have
     asked for less motion get the end state immediately. */
  var CHECK_TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  var CHECK_DASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>';
  var CHECK_BANG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6"/><path d="M12 16.5v.5"/></svg>';
  var CHECK_MARK = { ok: CHECK_TICK, info: CHECK_DASH, bad: CHECK_BANG };

  // The five checks, computed in src/health.js out of stored state, the
  // working-hours calendar, the guard's ceiling and the activity log. They
  // used to be a page of their own; they're per-employee facts, so they
  // live with the employee.
  function buildChecks(h) {
    var list = HL.el("ul", "hx-checks mc-checks");
    (h.checks || []).forEach(function (c) {
      var li = HL.el("li", "hx-check");
      li.dataset.tone = c.tone;
      var ic = HL.el("span", "hx-mark");
      ic.innerHTML = CHECK_MARK[c.tone] || CHECK_DASH;
      li.appendChild(ic);
      var txt = HL.el("span", "hx-check-t");
      txt.appendChild(HL.el("b", null, c.label));
      txt.appendChild(HL.el("span", null, c.detail));
      li.appendChild(txt);
      list.appendChild(li);
    });
    return list;
  }

  function openSheet(e, fromEl, onChanged, health) {
    var scrim = HL.el("div", "mc-scrim");
    var sheet = HL.el("div", "mc-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", e.name + ", " + e.role);
    sheet.tabIndex = -1;

    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey);
      scrim.classList.remove("in");
      sheet.classList.remove("in");
      document.body.classList.remove("mc-open");
      window.setTimeout(function () { scrim.remove(); }, 200);
      if (fromEl && fromEl.focus) fromEl.focus();
    }
    function onKey(ev) {
      if (ev.key === "Escape") { ev.preventDefault(); close(); }
    }
    scrim.addEventListener("click", function (ev) { if (ev.target === scrim) close(); });
    document.addEventListener("keydown", onKey);

    var x = HL.el("button", "mc-x", "✕");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    sheet.appendChild(x);

    /* Simple sheet: who + switch, how much freedom, hours, what they do,
       one line if something needs you, and two buttons that go somewhere. */
    sheet.classList.add("mc2");
    sheet.dataset.who = e.id;
    var SHORT = { assisted: "Ask me first", supervised: "Routine alone", autonomous: "Fully alone" };

    var head = HL.el("div", "mc2-head");
    var face = HL.el("span", "mc2-face");
    face.innerHTML = HL.botFace(e.id);
    head.appendChild(face);
    var who = HL.el("div", "mc2-who");
    who.appendChild(HL.el("b", null, e.name));
    var roleLine = HL.el("span");
    who.appendChild(roleLine);
    head.appendChild(who);
    var pill = HL.el("span", "hx-state");   // kept for state updates, hidden
    var sw = HL.switchEl(e.enabled, function (isOn) {
      HL.post("/api/employees/" + e.id, { enabled: isOn }, "PATCH")
        .then(function () {
          e.enabled = isOn;
          sheet.dataset.state = teamState(e);
          paint();
          HL.toast(e.name + (isOn ? " is on" : " is paused"));
          if (onChanged) onChanged();
        })
        .catch(function (err) { HL.toast(err.message, true); });
    });
    if (!e.ready) { sw.classList.add("is-locked"); var si = sw.querySelector("input"); if (si) si.disabled = true; }
    head.appendChild(sw);
    sheet.appendChild(head);

    sheet.appendChild(HL.el("p", "mc2-desc", e.description));

    // freedom
    var fr = HL.el("div", "mc2-sec");
    fr.appendChild(HL.el("div", "mc2-h", "How much can " + e.name + " do alone?"));
    var seg = HL.el("div", "mc2-seg");
    var segNote = HL.el("p", "mc2-note");
    fr.appendChild(seg); fr.appendChild(segNote);
    sheet.appendChild(fr);

    // hours
    var hr = HL.el("div", "mc2-line");
    hr.innerHTML = '<span class="mc2-k">Works</span><b>' + HL.esc(e.scheduleLabel || "Always on") + "</b>" +
      (e.onDuty === false && e.nextOnDutyLabel ? '<em>back ' + HL.esc(e.nextOnDutyLabel) + "</em>" : "");
    var hrGo = HL.el("button", "mc2-link", "Change");
    hrGo.type = "button";
    hrGo.addEventListener("click", function () { close(); location.hash = "#/workflows?emp=" + e.id; });
    hr.appendChild(hrGo);
    sheet.appendChild(hr);

    // one thing that needs you, if any
    var issue = e.enabled && health && (health.checks || []).filter(function (c) { return c.tone === "bad" || c.tone === "warn"; })[0];
    if (!e.ready) issue = { label: "Needs setting up", detail: "Needs " + (e.needs || [])[0] + "." };
    if (issue) {
      var iw = HL.el("div", "mc2-issue");
      iw.innerHTML = "<b>" + HL.esc(issue.label) + "</b><span>" + HL.esc(issue.detail || "") + "</span>";
      sheet.appendChild(iw);
    }

    function paint() {
      roleLine.textContent = e.role + " · " + stateWord(e);
      seg.innerHTML = "";
      LEVELS.forEach(function (lv) {
        var b = HL.el("button", "mc2-opt" + (e.mode === lv.id ? " on" : ""), SHORT[lv.id] || lv.name);
        b.type = "button";
        b.disabled = !e.enabled || !e.ready;
        b.addEventListener("click", function () {
          if (e.mode === lv.id) return;
          var prev = e.mode;
          e.mode = lv.id; paint();
          HL.post("/api/employees/" + e.id, { mode: lv.id }, "PATCH")
            .then(function () { HL.toast(e.name + ": " + (SHORT[lv.id] || lv.name)); if (onChanged) onChanged(); })
            .catch(function (err) { e.mode = prev; paint(); HL.toast(err.message, true); });
        });
        seg.appendChild(b);
      });
      var cur = LEVELS.filter(function (l) { return l.id === e.mode; })[0];
      segNote.textContent = !e.enabled ? "Switch " + e.name + " on to choose." : (cur ? cur.blurb : "");
    }
    paint();

    // buttons that go somewhere
    var acts = HL.el("div", "mc2-acts");
    if (!e.ready) {
      var fix = HL.el("button", "btn", "Set up " + e.name);
      fix.type = "button";
      fix.addEventListener("click", function () { close(); location.hash = "#/integrations"; });
      acts.appendChild(fix);
    } else {
      var ask = HL.el("button", "btn mc2-ask", "Ask " + e.name + " something");
      ask.type = "button";
      ask.addEventListener("click", function () {
        close();
        setTimeout(function () { if (HL.openAssistant) HL.openAssistant(e.name + ", "); }, 200);
      });
      acts.appendChild(ask);
    }
    var links = HL.el("div", "mc2-links");
    var work = HL.el("button", "btn ghost", "See their work");
    work.type = "button";
    work.addEventListener("click", function () { close(); location.hash = "#/employee?emp=" + e.id; });
    var hrsBtn = HL.el("button", "btn ghost", "Set hours · " + (e.scheduleLabel || "Always on"));
    hrsBtn.type = "button";
    hrsBtn.addEventListener("click", function () { close(); location.hash = "#/workflows?emp=" + e.id; });
    links.appendChild(work); links.appendChild(hrsBtn);
    acts.appendChild(links);
    sheet.appendChild(acts);

    sheet.dataset.state = teamState(e);
    scrim.appendChild(sheet);
    document.body.appendChild(scrim);
    document.body.classList.add("mc-open");

    // grow it out of the card
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var from = fromEl && fromEl.getBoundingClientRect();
    if (from && !reduce) {
      var to = sheet.getBoundingClientRect();
      var sx = Math.max(0.2, from.width / to.width);
      var sy = Math.max(0.2, from.height / to.height);
      var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
      var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
      sheet.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")";
      sheet.style.opacity = "0";
      // next frame, let it settle to its real place
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          sheet.style.transform = "";
          sheet.style.opacity = "";
          scrim.classList.add("in");
          sheet.classList.add("in");
        });
      });
    } else {
      scrim.classList.add("in");
      sheet.classList.add("in");
    }
    sheet.focus();
    return close;
  }

  function stateWord(e) {
    if (!e.ready) return "Setup needed";
    if (!e.enabled) return "Paused";
    return e.onDuty === false ? "Off shift" : "On duty";
  }

  HL.pages.employees = {
    title: "AI Team",
    render: function () {
      return Promise.all([
        HL.api("/api/employees"),
        HL.api("/api/team-health").catch(function () { return null; }),
        Promise.all([
          HL.api("/api/stats").catch(function () { return null; }),
          HL.api("/api/website").catch(function () { return null; }),
          HL.api("/api/activity").catch(function () { return []; }),
        ]).then(function (r) { return { stats: r[0], website: r[1], activity: r[2] }; }),
      ]).then(function (res) {
        var emps = res[0] || [];
        var hd = res[1];
        var healthOf = {};
        if (hd) (hd.team || []).forEach(function (t) { healthOf[t.id] = t; });
        var root = HL.el("div", "hx hx-team");

        var head = HL.el("div", "hx-head");
        var left = HL.el("div");
        left.appendChild(HL.el("h2", null, "Your AI team"));
        left.appendChild(HL.el("p", null,
          "Ask anyone to do something. They'll do it and tell you what they did."));
        head.appendChild(left);

        // The headline is whatever is most worth knowing: if something needs
        // you, that; otherwise how many are actually on.
        var needs = hd ? hd.summary.needsYou : 0;
        var on = emps.filter(function (x) { return x.enabled && x.onDuty !== false; }).length;
        var score = HL.el("button", "hx-score2" + (needs ? " warn" : "")); /* kept for repaintHead, not shown */
        score.type = "button";
        var dots = HL.el("span", "hx-dots");
        emps.forEach(function (x) {
          var d = HL.el("i", "hx-dot" + (x.enabled && x.onDuty !== false ? " on" : ""));
          d.dataset.who = x.id;
          d.title = x.name + (x.enabled ? (x.onDuty !== false ? " · on duty" : " · off shift") : " · switched off");
          dots.appendChild(d);
        });
        score.appendChild(dots);
        var st = HL.el("span", "hx-score2-t");
        st.innerHTML = "<span><b>" + on + "/" + emps.length + "</b> on duty</span>" +
          (needs ? '<em>' + needs + (needs === 1 ? " needs" : " need") + " you</em>" : "");
        score.appendChild(st);
        score.addEventListener("click", function () {
          var first = document.querySelector(needs ? '.hx-card[data-state="needs"], .hx-card[data-state="wait"]' : ".hx-card");
          if (first) { first.scrollIntoView({ behavior: "smooth", block: "center" }); first.classList.add("hx-flash"); setTimeout(function () { first.classList.remove("hx-flash"); }, 1200); }
        });
        root.appendChild(head);
        root.classList.add("hx-fit");
        // A teammate's settings open as a sheet over the chat (Settings button)
        HL.teamSettings = function (id) {
          var e = emps.filter(function (x) { return x.id === id; })[0];
          if (!e) return;
          var old = document.querySelector(".ts-veil"); if (old) old.remove();
          var veil = HL.el("div", "ts-veil");
          var sheet = HL.el("div", "ts-sheet");
          sheet.setAttribute("role", "dialog");
          sheet.setAttribute("aria-label", e.name + " settings");
          var top = HL.el("div", "ts-top");
          top.appendChild(HL.el("b", null, e.name));
          var x = HL.el("button", "ts-x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close");
          top.appendChild(x);
          sheet.appendChild(top);
          var body = HL.el("div", "ts-body");
          body.appendChild(buildTeamCard(e));
          // Message closes the sheet: the chat is right behind it
          body.addEventListener("click", function (ev) { var t = ev.target.closest("button"); if (t && /^Message /.test(t.textContent)) close(); }, true);
          sheet.appendChild(body);
          veil.appendChild(sheet);
          function close() { veil.classList.remove("in"); setTimeout(function () { veil.remove(); }, 200); document.removeEventListener("keydown", esc); }
          function esc(ev) { if (ev.key === "Escape") close(); }
          x.addEventListener("click", close);
          veil.addEventListener("click", function (ev) { if (ev.target === veil) close(); });
          document.addEventListener("keydown", esc);
          // going to another page (Custom hours, All their work) closes the sheet
          window.addEventListener("hashchange", close, { once: true });
          document.body.appendChild(veil);
          requestAnimationFrame(function () { veil.classList.add("in"); });
        };
        if (HL.teamWindow) {
          root.appendChild(HL.teamWindow(emps));
          var sh = HL.el("div", "tw-sub");
          sh.appendChild(HL.el("h3", null, "Everyone at a glance"));
          sh.appendChild(HL.el("p", null, "Switch anyone on or off, choose how much they decide alone, set their hours and skills — all right here."));
          root.appendChild(sh);
        }

        // A plain grid of teammates. Every control lives on the card: on/off,
        // how much they decide alone, hours, skills, and what they've done
        // or are waiting on. No sheet to open, nothing hidden.
        var extra = res[2] || {};
        var TYPE_OWNER = {
          media: "social", video: "social", published: "social", scheduled: "social", content: "social",
          created: "social", updated: "social", failed: "social", deleted: "social", paused: "social",
          lead: "sales", task: "sales", sms: "sales",
          appointment: "receptionist", calendar: "receptionist", call: "receptionist",
          website: "web", wordpress: "web",
          research: "manager", budget: "manager",
          message: "support", whatsapp: "support", knowledge: "support",
        };
        var grid = HL.el("section", "tm-grid");
        var ORDER = ["social", "support", "receptionist", "sales", "web", "manager"];
        void grid; void ORDER;

        function repaintHead() {
          var onNow = emps.filter(function (x) { return x.enabled && x.onDuty !== false; }).length;
          var b = st.querySelector("b"); if (b) b.textContent = onNow + "/" + emps.length;
          [].forEach.call(dots.children, function (d) {
            var x = emps.filter(function (y) { return y.id === d.dataset.who; })[0];
            if (x) d.classList.toggle("on", !!(x.enabled && x.onDuty !== false));
          });
        }

        function buildTeamCard(e) {
          var card = HL.el("article", "tm-card");
          card.dataset.who = e.id;
          card.dataset.state = teamState(e);
          var locked = !e.ready;

          function rebuild() {
            var fresh = buildTeamCard(e);
            card.replaceWith(fresh);
            repaintHead();
          }
          function save(patch, okMsg, undo) {
            return HL.post("/api/employees/" + e.id, patch, "PATCH")
              .then(function (row) {
                if (row && typeof row === "object") Object.keys(row).forEach(function (k) { e[k] = row[k]; });
                HL.toast(okMsg); rebuild();
              })
              .catch(function (err) { if (undo) undo(); HL.toast(err.message, true); rebuild(); });
          }

          // who + switch
          var top = HL.el("div", "tm-top");
          var face = HL.el("span", "tm-face");
          face.innerHTML = HL.botFace(e.id);
          top.appendChild(face);
          var who = HL.el("div", "tm-who");
          who.appendChild(HL.el("b", null, e.name));
          who.appendChild(HL.el("span", null, e.role));
          top.appendChild(who);
          var sw = HL.switchEl(e.enabled, function (isOn) {
            var was = e.enabled; e.enabled = isOn;
            save({ enabled: isOn }, e.name + (isOn ? " is on" : " is paused"), function () { e.enabled = was; });
          });
          sw.classList.add("tm-switch");
          sw.title = e.enabled ? "Pause " + e.name : "Switch " + e.name + " on";
          if (locked) { var si = sw.querySelector("input"); if (si) si.disabled = true; }
          top.appendChild(sw);
          card.appendChild(top);

          var status = HL.el("div", "tm-status");
          status.appendChild(HL.el("i", "tm-dot"));
          status.appendChild(HL.el("span", null, locked ? "Needs setting up"
            : !e.enabled ? "Paused"
            : e.onDuty === false ? "Off shift" + (e.nextOnDutyLabel ? " · back " + e.nextOnDutyLabel : "")
            : "Working now"));
          card.appendChild(status);

          card.appendChild(HL.el("p", "tm-desc", e.description));

          if (locked) {
            var need = HL.el("div", "tm-need");
            need.appendChild(HL.el("span", null, "Needs " + ((e.needs || [])[0] || "a quick setup") + "."));
            var setup = HL.el("button", "btn", "Set up " + e.name);
            setup.type = "button";
            setup.addEventListener("click", function () { location.hash = "#/integrations"; });
            need.appendChild(setup);
            card.appendChild(need);
          }

          // how much they decide alone
          var SHORT = { assisted: "Ask me first", supervised: "Routine alone", autonomous: "Fully alone" };
          var fr = HL.el("div", "tm-sec");
          fr.appendChild(HL.el("div", "tm-k", "Decides alone"));
          var seg = HL.el("div", "tm-seg");
          seg.setAttribute("role", "radiogroup");
          seg.setAttribute("aria-label", "How much " + e.name + " decides alone");
          LEVELS.forEach(function (lv) {
            var b = HL.el("button", "tm-opt" + (e.mode === lv.id ? " on" : ""), SHORT[lv.id] || lv.name);
            b.type = "button";
            b.setAttribute("role", "radio");
            b.setAttribute("aria-checked", e.mode === lv.id ? "true" : "false");
            b.title = lv.blurb;
            b.disabled = locked || !e.enabled;
            b.addEventListener("click", function () {
              if (e.mode === lv.id) return;
              var prev = e.mode; e.mode = lv.id;
              save({ mode: lv.id }, e.name + ": " + SHORT[lv.id], function () { e.mode = prev; });
            });
            seg.appendChild(b);
          });
          fr.appendChild(seg);
          var cur = LEVELS.filter(function (l) { return l.id === e.mode; })[0];
          fr.appendChild(HL.el("p", "tm-note", !e.enabled && !locked ? "Switch " + e.name + " on to change this." : (cur ? cur.blurb : "")));
          card.appendChild(fr);

          // hours
          var BUSINESS = { days: { mon: [[9, 17]], tue: [[9, 17]], wed: [[9, 17]], thu: [[9, 17]], fri: [[9, 17]] } };
          var hoursNow = !e.schedule ? "always" : sameSchedule(e.schedule, BUSINESS) ? "business" : "custom";
          var hr = HL.el("div", "tm-sec");
          hr.appendChild(HL.el("div", "tm-k", "Works"));
          var hseg = HL.el("div", "tm-seg");
          [
            { id: "always", label: "Always on", sched: null },
            { id: "business", label: "Mon–Fri 9–5", sched: BUSINESS },
            { id: "custom", label: hoursNow === "custom" ? "Custom ✎" : "Custom…" },
          ].forEach(function (o) {
            var b = HL.el("button", "tm-opt" + (hoursNow === o.id ? " on" : ""), o.label);
            b.type = "button";
            b.disabled = locked;
            b.addEventListener("click", function () {
              if (o.id === "custom") { location.hash = "#/workflows?emp=" + e.id; return; }
              if (hoursNow === o.id) return;
              save({ schedule: o.sched }, e.name + " works " + o.label.toLowerCase());
            });
            hseg.appendChild(b);
          });
          hr.appendChild(hseg);
          if (hoursNow === "custom") hr.appendChild(HL.el("p", "tm-note", e.scheduleLabel || ""));
          card.appendChild(hr);

          // waiting for you
          var waits = waitingFor(e);
          if (waits) {
            var wt = HL.el("button", "tm-wait");
            wt.type = "button";
            wt.appendChild(HL.el("span", null, waits.text));
            wt.appendChild(HL.el("b", null, "Review →"));
            wt.addEventListener("click", function () { location.hash = waits.href; });
            card.appendChild(wt);
          }

          // recent work
          var recent = recentFor(e);
          var rw = HL.el("div", "tm-sec");
          rw.appendChild(HL.el("div", "tm-k", "Recently"));
          if (!recent.length) rw.appendChild(HL.el("p", "tm-note", "Nothing yet."));
          else {
            var ul = HL.el("ul", "tm-recent");
            recent.forEach(function (a) {
              var li = HL.el("li");
              li.appendChild(HL.el("span", null, a.message));
              li.appendChild(HL.el("time", null, ago(a.at)));
              ul.appendChild(li);
            });
            rw.appendChild(ul);
          }
          card.appendChild(rw);

          // skills, loaded when opened
          var sk = HL.el("details", "tm-skills");
          var sum = HL.el("summary", null, "Skills");
          sk.appendChild(sum);
          var skBody = HL.el("div", "tm-skbody");
          sk.appendChild(skBody);
          var loaded = false;
          sk.addEventListener("toggle", function () {
            if (!sk.open || loaded) return;
            loaded = true;
            skBody.textContent = "Loading…";
            HL.api("/api/employees/" + e.id + "/permissions").then(function (pm) {
              skBody.textContent = "";
              var granted = [];
              (pm.groups || []).forEach(function (g) { g.abilities.forEach(function (a) { if (a.granted) granted.push(a.key); }); });
              sum.textContent = "Skills · " + granted.length + " on";
              (pm.groups || []).forEach(function (g) {
                if (!g.allowedNow) skBody.appendChild(HL.el("p", "tm-note", "These need \u201cFully alone\u201d to actually run:"));
                g.abilities.forEach(function (a) {
                  var row = HL.el("label", "tm-skill" + (g.allowedNow ? "" : " dim"));
                  var cb = document.createElement("input");
                  cb.type = "checkbox"; cb.checked = a.granted; cb.disabled = locked;
                  cb.addEventListener("change", function () {
                    var set = granted.filter(function (k) { return k !== a.key; });
                    if (cb.checked) set.push(a.key);
                    cb.disabled = true;
                    HL.post("/api/employees/" + e.id, { tools: set }, "PATCH")
                      .then(function () { granted = set; a.granted = cb.checked; sum.textContent = "Skills · " + set.length + " on"; HL.toast(e.name + (cb.checked ? " can " : " can no longer ") + a.label.toLowerCase()); })
                      .catch(function (err) { cb.checked = !cb.checked; HL.toast(err.message, true); })
                      .then(function () { cb.disabled = locked; });
                  });
                  row.appendChild(cb);
                  row.appendChild(HL.el("span", null, a.label));
                  skBody.appendChild(row);
                });
              });
              if (pm.customised) {
                var reset = HL.el("button", "tm-link", "Reset to " + e.name + "\u2019s usual skills");
                reset.type = "button";
                reset.addEventListener("click", function () { save({ tools: null }, e.name + "\u2019s skills reset"); });
                skBody.appendChild(reset);
              }
            }).catch(function (err) { loaded = false; skBody.textContent = err.message; });
          });
          card.appendChild(sk);

          // actions
          var acts = HL.el("div", "tm-acts");
          var ask = HL.el("button", "btn", "Message " + e.name);
          ask.type = "button";
          ask.disabled = locked;
          ask.addEventListener("click", function () {
            var row = document.querySelector('.tw-rows .tw-row[data-who="' + e.id + '"]');
            if (row) { row.click(); window.scrollTo({ top: 0, behavior: "smooth" }); }
            else if (HL.openAssistant) HL.openAssistant(e.name + ", ");
          });
          var all = HL.el("button", "btn ghost", "All their work");
          all.type = "button";
          all.addEventListener("click", function () { location.hash = "#/employee?emp=" + e.id; });
          acts.appendChild(ask); acts.appendChild(all);
          card.appendChild(acts);
          return card;
        }

        function waitingFor(e) {
          var t = (extra.stats && extra.stats.totals) || {};
          if (e.id === "social" && t.drafts) return { text: t.drafts + (t.drafts === 1 ? " post" : " posts") + " waiting for your OK", href: "#/social" };
          if (e.id === "web" && extra.website && extra.website.hasDraft) return { text: "A website draft is waiting for your OK", href: "#/website" };
          var h = healthOf[e.id];
          if (h && h.needsYou && e.enabled) {
            var bad = (h.checks || []).filter(function (c) { return c.tone === "bad" || c.tone === "warn"; })[0];
            if (bad) return { text: bad.label, href: "#/employee?emp=" + e.id };
          }
          return null;
        }

        function recentFor(e) {
          var list = Array.isArray(extra.activity) ? extra.activity : [];
          var out = [];
          for (var i = list.length - 1; i >= 0 && out.length < 3; i--) {
            var a = list[i];
            if (!a || !a.message || a.type === "auth" || a.type === "system") continue;
            if (TYPE_OWNER[a.type] === e.id || String(a.message).indexOf(e.name) !== -1) out.push(a);
          }
          return out;
        }
        function ago(iso) {
          var s = (Date.now() - new Date(iso).getTime()) / 1000;
          if (!(s >= 0)) return "";
          if (s < 60) return "just now";
          if (s < 3600) return Math.floor(s / 60) + "m ago";
          if (s < 86400) return Math.floor(s / 3600) + "h ago";
          return Math.floor(s / 86400) + "d ago";
        }

        return root;
      });
    },
  };


  /* ================= WORKFLOWS & HOURS ======================================
     One employee's standing work, on its own page.

     Two halves, both real:

       What they run   — the workflows containing a step the engine performs
                         as this employee, with the run history it wrote.
                         There is no per-employee workflow record, so this is
                         derived from the same STAFF map that decides, at run
                         time, whether a step executes. If that map changes,
                         this page changes with it.

       When they work  — the weekly grid, which is the stored schedule that
                         src/guard.js reads before letting anything run. Edit
                         it here and an employee genuinely stops working
                         outside those hours.
  ========================================================================= */

  // The live pointerup handler for the hours grid, so re-rendering the page
  // replaces it instead of adding another.
  var ttRelease = null;

  var DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  var DAY_FULL = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday",
    fri: "Friday", sat: "Saturday", sun: "Sunday" };

  function hourText(h) {
    if (h === 0) return "midnight";
    if (h === 12) return "midday";
    return h < 12 ? h + "am" : (h - 12) + "pm";
  }

  // The stored schedule -> a 7x24 grid of booleans the editor can paint on.
  function gridFromSchedule(schedule) {
    var grid = {};
    DAY_ORDER.forEach(function (d) {
      grid[d] = [];
      for (var h = 0; h < 24; h++) {
        if (!schedule || !schedule.days) grid[d][h] = true;         // null = always on
        else {
          var ranges = schedule.days[d] || [];
          grid[d][h] = ranges.some(function (r) { return h >= r[0] && h < r[1]; });
        }
      }
    });
    return grid;
  }

  // ...and back, as the half-open ranges the server stores. The server
  // normalises again on arrival; this just keeps the payload small.
  function scheduleFromGrid(grid) {
    var days = {}, every = true;
    DAY_ORDER.forEach(function (d) {
      var ranges = [], start = null;
      for (var h = 0; h < 24; h++) {
        if (grid[d][h] && start === null) start = h;
        if ((!grid[d][h] || h === 23) && start !== null) {
          ranges.push([start, grid[d][h] && h === 23 ? 24 : h]);
          start = null;
        }
        if (!grid[d][h]) every = false;
      }
      days[d] = ranges;
    });
    return every ? null : { days: days };
  }

  // Compared through the same round trip, because the stored record omits
  // days that are empty while the grid always emits all seven. Without this
  // the editor opens already claiming unsaved changes.
  function canonSchedule(s) {
    return JSON.stringify(scheduleFromGrid(gridFromSchedule(s)));
  }

  function sameSchedule(a, b) {
    return canonSchedule(a) === canonSchedule(b);
  }

  HL.pages.workflows = {
    title: "Hours",
    render: function () {
      var q = new URLSearchParams((location.hash.split("?")[1] || ""));
      var id = q.get("emp") || "social";
      return Promise.all([
        HL.api("/api/employees"),
        HL.api("/api/workflows").catch(function () { return []; }),
        HL.api("/api/workflow-options").catch(function () { return {}; }),
      ]).then(function (res) {
        var emps = res[0] || [];
        var e = emps.find(function (x) { return x.id === id; }) || emps[0];
        var workflows = res[1] || [];
        var opts = res[2] || {};
        var staff = opts.staff || {};
        var actionLabel = {}, triggerLabel = {};
        (opts.actions || []).forEach(function (a) { actionLabel[a.id] = a.label; });
        (opts.triggers || []).forEach(function (t) { triggerLabel[t.id] = t.label; });

        var root = HL.el("div", "wf");
        root.dataset.who = id;

        var back = HL.el("button", "wf-back", "← Back to the team");
        back.type = "button";
        back.addEventListener("click", function () { location.hash = "#/employees"; });
        root.appendChild(back);

        /* ---- who ---- */
        var st = statusOf(e);
        var hero = HL.el("section", "flow-hero");
        var av = HL.el("div", "flow-face");
        if (HL.botFace) av.innerHTML = HL.botFace(e.id);
        hero.appendChild(av);
        var mid = HL.el("div", "flow-mid");
        var nameRow = HL.el("div", "flow-name");
        nameRow.appendChild(HL.el("h2", null, e.name));
        var pill = HL.el("span", "wfc-st " + st.cls);
        pill.appendChild(HL.el("i"));
        pill.appendChild(document.createTextNode(st.label));
        nameRow.appendChild(pill);
        mid.appendChild(nameRow);
        mid.appendChild(HL.el("p", "flow-role", e.role));
        hero.appendChild(mid);
        var toWork = HL.el("button", "btn ghost sm", "Open workspace");
        toWork.type = "button";
        toWork.addEventListener("click", function () { location.hash = "#/employee?emp=" + e.id; });
        hero.appendChild(toWork);
        root.appendChild(hero);

        /* ---- what they run ---- */
        var mine = workflowsFor(e.id, workflows, staff);
        var flowSec = HL.el("section", "dash-sec");
        flowSec.appendChild(sectionHead("What " + e.name + " runs",
          "Automations with a step the engine performs as " + e.name + ".",
          linkBtn("Build an automation", "#/automations")));

        if (!mine.length) {
          var none = HL.el("div", "empty-note");
          if (!isStaffed(e.id, staff)) {
            none.appendChild(HL.el("b", null, e.name + " works when you ask"));
            none.appendChild(HL.el("p", null,
              "Automations run as Sage and Flynn for now. Ask " + e.name + " anything in chat."));
          } else {
            none.appendChild(HL.el("b", null, "Nothing scheduled for " + e.name + " yet"));
            none.appendChild(HL.el("p", null,
              "Automations that draft content or work leads will run as " + e.name + ". " +
              "Build one and it'll show up here with its run history."));
          }
          flowSec.appendChild(none);
        } else {
          var list = HL.el("div", "flow-list");
          mine.forEach(function (w) {
            var theirs = stepsFor(w, e.id, staff);
            var row = HL.el("div", "flow-card" + (w.enabled ? "" : " off"));

            var h = HL.el("div", "flow-card-h");
            var ht = HL.el("div", "flow-card-t");
            ht.appendChild(HL.el("b", null, w.name));
            ht.appendChild(HL.el("span", null,
              "When: " + (triggerLabel[w.trigger] || w.trigger)));
            h.appendChild(ht);
            var state = HL.el("span", "wfc-st " + (w.enabled ? "ok" : "off"));
            state.appendChild(HL.el("i"));
            state.appendChild(document.createTextNode(w.enabled ? "Live" : "Paused"));
            h.appendChild(state);
            row.appendChild(h);

            // every step, with this employee's own marked
            var steps = HL.el("ol", "flow-steps");
            (w.actions || []).forEach(function (a) {
              var isMine = staffOf(a.type, staff) === e.id;
              var li = HL.el("li", "flow-step" + (isMine ? " mine" : ""));
              li.appendChild(HL.el("span", "flow-step-l",
                actionLabel[a.type] || actionLabel[String(a.type).split(":")[0]] || a.type));
              if (isMine) li.appendChild(HL.el("span", "flow-who", e.name));
              steps.appendChild(li);
            });
            row.appendChild(steps);

            // real run history
            var runs = (w.runs || []).slice(-5).reverse();
            var foot = HL.el("div", "flow-runs");
            if (!runs.length) {
              foot.appendChild(HL.el("span", "dim", "Hasn't fired yet."));
            } else {
              var last = runs[0];
              var theirResults = (last.results || []).filter(function (r) {
                return staffOf(r.action, staff) === e.id;
              });
              var failed = theirResults.filter(function (r) { return !r.ok; });
              var dot = HL.el("span", "flow-run-dot " + (failed.length ? "bad" : "ok"));
              foot.appendChild(dot);
              foot.appendChild(HL.el("span", "flow-run-t",
                "Last ran " + timeAgo(last.at) +
                (theirResults.length
                  ? " — " + (failed.length
                    ? failed.length + " of " + theirResults.length + " of " + e.name + "'s steps failed"
                    : e.name + "'s " + (theirResults.length === 1 ? "step" : theirResults.length + " steps") + " ran")
                  : "")));
              if (runs.length > 1) {
                foot.appendChild(HL.el("span", "flow-run-n",
                  runs.length + " of the last " + (w.runs || []).length + " shown"));
              }
              if (failed.length && failed[0].error) {
                row.appendChild(HL.el("p", "flow-err", "Last error: " + failed[0].error));
              }
            }
            row.appendChild(foot);
            list.appendChild(row);
          });
          flowSec.appendChild(list);
          flowSec.appendChild(HL.el("p", "fine",
            "Which employee performs a step is decided by the automation engine, not set here — " +
            "that same decision is what stops a step running when " + e.name + " is switched off."));
        }
        root.appendChild(flowSec);

        /* ---- when they work ---- */
        var hoursSec = HL.el("section", "dash-sec");
        hoursSec.appendChild(sectionHead("When " + e.name + " works",
          "Outside these hours " + e.name + " won't do anything on their own — automations wait until they're back. You can still ask for anything in chat."));

        var saved = e.schedule || null;
        var grid = gridFromSchedule(saved);
        var cells = {};

        var tools = HL.el("div", "tt-tools");
        var summary = HL.el("div", "tt-summary");
        tools.appendChild(summary);
        var presets = HL.el("div", "tt-presets");
        function wk(days, a, b) { var o = {}; days.forEach(function (d) { o[d] = [[a, b]]; }); return { days: o }; }
        var WEEK = ["mon", "tue", "wed", "thu", "fri"];
        var BUILTIN = [
          { l: "Always on", s: null },
          { l: "Business hours", hint: "Mon–Fri 9am–5pm", s: wk(WEEK, 9, 17) },
          { l: "Long days", hint: "Mon–Fri 7am–7pm", s: wk(WEEK, 7, 19) },
          { l: "Shop hours", hint: "Mon–Fri 9–5, Sat 9–1", s: (function () { var x = wk(WEEK, 9, 17); x.days.sat = [[9, 13]]; return x; })() },
          { l: "Every day", hint: "7 days 8am–8pm", s: wk(DAY_ORDER, 8, 20) },
          { l: "Evenings", hint: "Every day 5pm–10pm", s: wk(DAY_ORDER, 17, 22) },
          { l: "Weekends", hint: "Sat–Sun 8am–6pm", s: wk(["sat", "sun"], 8, 18) },
          { l: "Clear", s: { days: {} } },
        ];
        function chip(label, hint, sched, del) {
          var b = HL.el("button", "tt-chip" + (del ? " mine" : ""));
          b.type = "button";
          b.innerHTML = "<span>" + HL.esc(label) + "</span>" + (hint ? "<small>" + HL.esc(hint) + "</small>" : "");
          b.addEventListener("click", function (ev) {
            if (ev.target.closest(".tt-chip-x")) return;
            grid = gridFromSchedule(sched); paintAll();
            presets.querySelectorAll(".tt-chip").forEach(function (x) { x.classList.toggle("on", x === b); });
          });
          if (del) {
            var x = HL.el("i", "tt-chip-x", "×");
            x.title = "Delete template";
            x.addEventListener("click", function () {
              if (!confirm("Delete the “" + label + "” template?")) return;
              HL.api("/api/hour-templates/" + del, { method: "DELETE" }).then(drawMine);
            });
            b.appendChild(x);
          }
          return b;
        }
        var builtinRow = HL.el("div", "tt-chips");
        BUILTIN.forEach(function (p) { builtinRow.appendChild(chip(p.l, p.hint, p.s)); });
        presets.appendChild(builtinRow);
        var mineRow = HL.el("div", "tt-chips tt-mine");
        presets.appendChild(mineRow);
        function drawMine() {
          HL.api("/api/hour-templates").then(function (r) {
            mineRow.innerHTML = "";
            var items = (r && r.items) || [];
            if (items.length) mineRow.appendChild(HL.el("span", "tt-mine-l", "Yours"));
            items.forEach(function (t) { mineRow.appendChild(chip(t.name, null, t.schedule, t.id)); });
            var save = HL.el("button", "tt-chip tt-save", "+ Save these hours as a template");
            save.type = "button";
            save.addEventListener("click", function () {
              var sched = scheduleFromGrid(grid);
              if (!sched) sched = gridToAlways();
              var name = prompt("Name this template (e.g. “Summer hours”)");
              if (!name || !name.trim()) return;
              HL.post("/api/hour-templates", { name: name.trim(), schedule: sched && sched.days ? sched : { days: fullWeek() } })
                .then(function () { HL.toast("Template saved"); drawMine(); })
                .catch(function (e) { HL.toast(e.message || "Couldn't save that", true); });
            });
            mineRow.appendChild(save);
          }).catch(function () {});
        }
        function fullWeek() { var o = {}; DAY_ORDER.forEach(function (d) { o[d] = [[0, 24]]; }); return o; }
        function gridToAlways() { return { days: fullWeek() }; }
        drawMine();
        tools.appendChild(presets);
        hoursSec.appendChild(tools);

        /* the grid — 7 rows of 24 hours, click or drag to paint */
        var tt = HL.el("div", "tt");
        var headRow = HL.el("div", "tt-row tt-head");
        headRow.appendChild(HL.el("div", "tt-day"));
        for (var h = 0; h < 24; h++) {
          var hl = HL.el("div", "tt-h", h % 3 === 0 ? (h === 0 ? "12am" : h === 12 ? "12pm" : h < 12 ? h + "am" : (h - 12) + "pm") : "");
          headRow.appendChild(hl);
        }
        tt.appendChild(headRow);

        // Releasing anywhere ends the drag, including outside the grid —
        // otherwise re-entering it would carry on painting. The router has no
        // teardown hook, so the previous page's listener is removed by hand
        // rather than left to pile up one per visit.
        var painting = false, paintTo = true;
        function endPaint() { painting = false; }
        if (ttRelease) document.removeEventListener("pointerup", ttRelease);
        ttRelease = endPaint;
        document.addEventListener("pointerup", ttRelease);

        DAY_ORDER.forEach(function (d) {
          var row = HL.el("div", "tt-row");
          row.appendChild(HL.el("div", "tt-day", DAY_FULL[d].slice(0, 3)));
          cells[d] = [];
          for (var hh = 0; hh < 24; hh++) {
            (function (day, hour) {
              var c = HL.el("button", "tt-c");
              c.type = "button";
              c.setAttribute("aria-label", DAY_FULL[day] + " " + hourText(hour));
              c.addEventListener("pointerdown", function (ev) {
                ev.preventDefault();
                painting = true;
                paintTo = !grid[day][hour];
                setCell(day, hour, paintTo);
              });
              c.addEventListener("pointerenter", function () {
                if (painting) setCell(day, hour, paintTo);
              });
              // Keyboard gets its own path rather than sharing click, which
              // a touch pointerdown can also raise — that double-fire would
              // toggle the cell straight back.
              c.addEventListener("keydown", function (ev) {
                if (ev.key !== " " && ev.key !== "Enter") return;
                ev.preventDefault();
                setCell(day, hour, !grid[day][hour]);
              });
              cells[day][hour] = c;
              row.appendChild(c);
            })(d, hh);
          }
          tt.appendChild(row);
        });
        hoursSec.appendChild(tt);

        var actions = HL.el("div", "tt-actions");
        var saveBtn = HL.el("button", "btn", "Save hours");
        saveBtn.type = "button";
        var resetBtn = HL.el("button", "btn ghost", "Undo changes");
        resetBtn.type = "button";
        actions.appendChild(saveBtn);
        actions.appendChild(resetBtn);
        var dirtyNote = HL.el("span", "tt-dirty", "");
        actions.appendChild(dirtyNote);
        hoursSec.appendChild(actions);

        hoursSec.appendChild(HL.el("p", "fine",
          "Hours are read on the server before anything runs, the same place the autonomy level is checked — " +
          "so this isn't a reminder, it's a stop. " +
          (e.timezone
            ? "Times are " + e.timezone + ", your business timezone from Settings."
            : "No business timezone is set, so these times follow the server's clock. " +
              "Set one in Settings and they'll follow your business day instead.")));

        function setCell(day, hour, on) {
          grid[day][hour] = on;
          cells[day][hour].classList.toggle("on", on);
          paintSummary();
        }

        function paintAll() {
          DAY_ORDER.forEach(function (d) {
            for (var i = 0; i < 24; i++) cells[d][i].classList.toggle("on", grid[d][i]);
          });
          paintSummary();
        }

        function paintSummary() {
          var next = scheduleFromGrid(grid);
          var hours = 0;
          DAY_ORDER.forEach(function (d) {
            for (var i = 0; i < 24; i++) if (grid[d][i]) hours++;
          });
          summary.innerHTML = "";
          summary.appendChild(HL.el("b", null,
            next === null ? "Always on" : hours === 0 ? "Never on duty" : hours + " hours a week"));
          summary.appendChild(HL.el("span", null,
            next === null
              ? e.name + " can work at any hour."
              : hours === 0
                ? e.name + " will never act — only look things up and answer you."
                : "Selected across " + DAY_ORDER.filter(function (d) {
                  return grid[d].some(Boolean);
                }).length + " days."));
          var dirty = !sameSchedule(next, saved);
          saveBtn.disabled = !dirty;
          resetBtn.disabled = !dirty;
          if (dirty) HL.unsaved.set("hours", { el: root, save: function () { saveBtn.click(); }, cancel: function () { resetBtn.click(); } });
          else HL.unsaved.clear("hours");
          dirtyNote.textContent = dirty ? "Unsaved changes" : "";
        }

        saveBtn.addEventListener("click", function () {
          var next = scheduleFromGrid(grid);
          saveBtn.disabled = true;
          HL.post("/api/employees/" + e.id, { schedule: next }, "PATCH")
            .then(function (updated) {
              saved = updated.schedule || null;
              grid = gridFromSchedule(saved);
              e.schedule = saved;
              e.onDuty = updated.onDuty;
              e.nextOnDutyLabel = updated.nextOnDutyLabel;
              paintAll();
              var s2 = statusOf(e);
              pill.className = "wfc-st " + s2.cls;
              pill.innerHTML = "";
              pill.appendChild(HL.el("i"));
              pill.appendChild(document.createTextNode(s2.label));
              HL.toast(e.name + "'s hours saved" + (updated.scheduleLabel ? " — " + updated.scheduleLabel : next ? "" : " — always on"));
            })
            .catch(function (err) {
              saveBtn.disabled = false;
              HL.toast(err.message, true);
            });
        });

        resetBtn.addEventListener("click", function () {
          grid = gridFromSchedule(saved);
          paintAll();
        });

        paintAll();
        root.appendChild(hoursSec);
        return root;
      });
    },
  };

  /* ================= ONE EMPLOYEE — their own office ================= */
  var EMP_CHIPS = {
    social: ["Write next week's posts", "What's performing best?", "Make me a TikTok video"],
    support: ["What would you tell a customer who asks about prices?", "What can't you answer yet?"],
    receptionist: ["What's booked this week?", "Book a test appointment tomorrow 10am"],
    sales: ["Which leads are going cold?", "Draft a follow-up for my newest lead"],
    web: ["How's our website looking?", "Research a competitor's site"],
    manager: ["How's the business going?", "Who's our competition?", "What should we do differently?"],
  };
  var EMP_GREET = {
    social: "I run your content — writing, pictures, the calendar, the lot. What do you want out there?",
    support: "I answer your customers from what your business has actually said. Ask me anything they'd ask.",
    receptionist: "I keep the diary. Bookings, availability, reminders — try me.",
    sales: "I watch your pipeline so nothing goes cold. Want a look at your leads?",
    web: "Your website's mine — I build it, change it, and keep it safe. What needs doing?",
    manager: "I keep the whole operation honest — numbers, insights, the rest of the team. What do you want to know?",
  };

  /* Per-employee performance, built only from records that genuinely carry
     attribution. Posts stamp createdBy:"sage"; lead notes and follow-ups
     stamp createdBy:"workflow:…". Nothing attributes a record to Riley or
     Harper, so those two say so instead of showing a confident zero. */
  function perfFor(e, data) {
    var t = (data.stats && data.stats.totals) || {};
    if (e.id === "social") {
      var mine = (data.posts || []).filter(function (p) { return p.createdBy === "sage"; });
      return { rows: [
        { label: "Posts written", value: mine.length },
        { label: "Published", value: t.postsPublished || 0,
          note: (data.posts || []).some(function (p) { return p.simulated; })
            ? "previews — no platform connected" : null },
        { label: "Scheduled", value: t.postsScheduled || 0 },
        { label: "Awaiting your approval", value: t.drafts || 0, tone: t.drafts ? "warn" : "" },
        { label: "Failed", value: t.postsFailed || 0, tone: t.postsFailed ? "bad" : "" },
      ] };
    }
    if (e.id === "sales") {
      var leads = data.leads || [];
      var aiNotes = 0, fuDone = 0, fuOpen = 0;
      leads.forEach(function (l) {
        (l.notes || []).forEach(function (n) { if (String(n.by || "").indexOf("workflow:") === 0) aiNotes++; });
        (l.followUps || []).forEach(function (f) {
          if (String(f.createdBy || "").indexOf("workflow:") !== 0) return;
          if (f.done) fuDone++; else fuOpen++;
        });
      });
      return { rows: [
        { label: "Customers in the pipeline", value: t.leads || 0 },
        { label: "Follow-ups drafted", value: aiNotes },
        { label: "Follow-ups completed", value: fuDone },
        { label: "Still outstanding", value: fuOpen, tone: fuOpen ? "warn" : "" },
      ] };
    }
    if (e.id === "web") {
      var w = data.website || {};
      return { rows: [
        { label: "Website", value: w.mode === "built" ? "Built here" : w.mode === "external" ? "External" : "None" },
        { label: "Draft waiting", value: w.hasDraft ? "Yes" : "No", tone: w.hasDraft ? "warn" : "" },
        { label: "Published versions", value: (w.versions || []).length, note: "last 10 kept" },
      ] };
    }
    if (e.id === "manager") {
      return { rows: [
        { label: "Competitors researched", value: (data.competitors || []).length, note: "last 12 kept" },
        { label: "Workflows running", value: t.workflows || 0 },
      ], missing: "Reports aren't stored once written, so there's no count of them yet." };
    }
    if (e.id === "receptionist") {
      return { rows: [
        { label: "Appointments in the book", value: t.appointments || 0 },
        { label: "Coming up", value: t.upcoming || 0 },
      ], missing: "Calls aren't recorded yet — Harper needs a phone number connected before there's anything to count. Bookings above include ones you made yourself; nothing marks who created them." };
    }
    return { rows: [], missing: "Riley's conversations aren't stored here yet, so there's nothing to measure." };
  }

  HL.pages.employee = {
    title: "AI Team",
    render: function () {
      var q = new URLSearchParams((location.hash.split("?")[1] || ""));
      var id = q.get("emp") || "manager";
      return HL.api("/api/employees").then(function (emps) {
        var e = emps.find(function (x) { return x.id === id; }) || emps[0];
        var root = HL.el("div", "emp-office");
        root.dataset.who = id;

        // What this build genuinely doesn't record. Collected as the page
        // fills and said once, quietly, at the bottom — rather than as three
        // empty panels in the middle claiming most of the screen.
        var notTracked = ["what " + e.name + " is working on right now — a job isn't recorded start to finish yet"];

        var back = HL.el("button", "wf-back", "← All employees");
        back.type = "button";
        back.addEventListener("click", function () { location.hash = "#/employees"; });
        root.appendChild(back);

        /* ---- A. overview ---- */
        var st = statusOf(e);
        var hero = HL.el("section", "empo-hero");
        var av = HL.el("div", "empo-face" + (e.enabled ? " on-duty" : ""));
        av.dataset.emp = e.id;
        if (HL.botFace) av.innerHTML = HL.botFace(e.id);
        hero.appendChild(av);
        var mid = HL.el("div", "empo-mid");
        mid.appendChild(HL.el("h2", "empo-name", e.name));
        mid.appendChild(HL.el("div", "empo-role", e.role));
        var stEl = HL.el("div", "empo-state " + st.cls, st.label);
        mid.appendChild(stEl);
        mid.appendChild(HL.el("p", "empo-desc", e.description));
        hero.appendChild(mid);

        var ctl = HL.el("div", "empo-ctl");
        var sw = HL.switchEl(e.enabled, function (isOn) {
          HL.post("/api/employees/" + e.id, { enabled: isOn }, "PATCH").then(function () {
            e.enabled = isOn;
            var s2 = statusOf(e);
            av.classList.toggle("on-duty", isOn);
            stEl.className = "empo-state " + s2.cls;
            stEl.textContent = s2.label;
            HL.toast(e.name + (isOn ? " is on duty" : " paused"));
            paintAutonomy();
          });
        });
        if (!e.ready) {
          sw.classList.add("is-locked");
          var si = sw.querySelector("input");
          if (si) si.disabled = true;
        }
        ctl.appendChild(HL.el("span", "empo-ctl-l", e.enabled ? "On" : "Off"));
        ctl.appendChild(sw);
        hero.appendChild(ctl);
        root.appendChild(hero);

        if (!e.ready && (e.needs || []).length) {
          var blocked = HL.el("div", "empo-blocked");
          blocked.appendChild(HL.el("b", null, "Setup required before " + e.name + " can start"));
          blocked.appendChild(HL.el("p", null, "Needs " + e.needs[0] + ". Until that's connected, switching " +
            e.name + " on would mean callers reach silence — so the switch stays locked."));
          var go = HL.el("button", "btn sm", "Go to Connections");
          go.addEventListener("click", function () { location.hash = "#/integrations"; });
          blocked.appendChild(go);
          root.appendChild(blocked);
        }

        /* ---- autonomy ---- */
        var autoSec = HL.el("section", "dash-sec");
        autoSec.appendChild(sectionHead("Autonomy", "How much " + e.name + " can do without asking you."));
        var autoBox = HL.el("div");
        autoSec.appendChild(autoBox);
        function paintAutonomy() {
          autoBox.innerHTML = "";
          if (!e.enabled) {
            autoBox.appendChild(HL.el("p", "dim pad-sm",
              e.ready ? "Switch " + e.name + " on to choose an autonomy level."
                      : e.name + " can't be given autonomy until setup is finished."));
            return;
          }
          autoBox.appendChild(autonomyPicker(e, function () { paintPerms(); }));
          var cur = LEVELS.filter(function (l) { return l.id === e.mode; })[0];
          if (cur) autoBox.appendChild(HL.el("p", "auto-detail", cur.detail));
        }
        paintAutonomy();
        root.appendChild(autoSec);

        /* ---- working hours ----
           This block used to say there was no working-hours system and that
           building the controls first would be a settings page that does
           nothing. Both were true when it was written and neither is now:
           there is a real 7x24 editor on the workflows page, the schedule is
           stored per employee, and src/guard.js refuses an off-shift action.
           A note explaining that a built feature doesn't exist is worse than
           no note, so it reports the actual schedule and links to the editor. */
        var schSec = HL.el("section", "dash-sec");
        schSec.appendChild(sectionHead("Working hours", "When " + e.name + " is allowed to act."));
        // A fact, so it gets the panel treatment rather than `empty-note`,
        // which is the dashed box this app uses for "there's nothing here".
        var sbox = HL.el("div", "empo-fact");
        sbox.appendChild(HL.el("span", "empo-fact-l", "Working hours"));
        sbox.appendChild(HL.el("b", null, e.scheduleLabel || "Always on"));
        var sline = e.onDuty
          ? e.name + " is on shift right now."
          : (e.nextOnDutyLabel ? e.name + " is off shift — back " + e.nextOnDutyLabel + "." : e.name + " is off shift.");
        if (e.timezone) sline += " Times are " + e.timezone + ".";
        sbox.appendChild(HL.el("p", null, sline +
          " Outside these hours the server refuses anything " + e.name + " tries to do, so this is a real fence rather than a label."));
        schSec.appendChild(sbox);
        var schLink = HL.el("button", "btn ghost", "Set hours");
        schLink.type = "button";
        schLink.addEventListener("click", function () { location.hash = "#/workflows?emp=" + e.id; });
        schSec.appendChild(schLink);
        root.appendChild(schSec);

        /* ---- E. skills — the real allowlist, and it is editable ----
           This was a read-only receipt with a note explaining that it
           deliberately wasn't editable. It is now, because the allowlist
           moved into storage: ticking a box PATCHes the employee's skill
           list, which is the same list the model is handed next turn and
           the same list the router scores on when it picks who takes a job.

           What is still NOT editable here is how far a skill may go. That
           is the autonomy ceiling in src/guard.js, set by the picker higher
           up this page — so a skill can be ticked and still be refused, and
           the level headings say exactly when. */
        // The full skill list is a power-user tool: folded away by default.
        var permSec = HL.el("details", "dash-sec emp-adv");
        var permSum = HL.el("summary", null);
        permSum.innerHTML = "<b>Fine-tune what " + HL.esc(e.name) + " can do</b><span>Advanced · tick individual skills on or off</span>";
        permSec.appendChild(permSum);
        var permBox = HL.el("div");
        permBox.appendChild(HL.el("div", "sk-line"));
        permSec.appendChild(permBox);
        root.appendChild(permSec);

        var permSaving = false;

        function saveSkills(next, note) {
          permSaving = true;
          permBox.setAttribute("data-saving", "");
          return HL.post("/api/employees/" + e.id, { tools: next }, "PATCH")
            .then(function () { if (note) HL.toast(note); })
            .catch(function (err) { HL.toast(err.message || "Couldn't save that.", true); })
            .then(function () {
              permSaving = false;
              permBox.removeAttribute("data-saving");
              // repaint from the server rather than from what we hoped —
              // it cleans and dedupes, and the counts have to match it
              paintPerms();
            });
        }

        function paintPerms() {
          HL.api("/api/employees/" + e.id + "/permissions").then(function (p) {
            permBox.innerHTML = "";
            var LEVEL_TITLE = {
              read: "Looking things up",
              prepare: "Drafting and preparing",
              act: "Acting for real",
              critical: "Can't be undone",
            };
            var LEVEL_SUB = {
              read: "Never needs permission — reading can't change anything.",
              prepare: "Makes things, but nothing reaches a customer without you.",
              act: "Puts things on the schedule and in the diary for real.",
              critical: "Publishes, or changes another employee. No undo.",
            };

            var granted = [];
            p.groups.forEach(function (g) {
              g.abilities.forEach(function (a) { if (a.granted) granted.push(a.key); });
            });

            p.groups.forEach(function (g) {
              var blk = HL.el("div", "perm-blk" + (g.allowedNow ? "" : " locked"));
              var h = HL.el("div", "perm-h");
              h.appendChild(HL.el("b", null, LEVEL_TITLE[g.level] || g.level));
              h.appendChild(HL.el("span", "perm-tag", g.allowedNow
                ? "Allowed in " + p.mode
                : "Needs a higher autonomy"));
              blk.appendChild(h);
              blk.appendChild(HL.el("p", "perm-sub", LEVEL_SUB[g.level] || ""));

              var ul = HL.el("div", "perm-list");
              g.abilities.forEach(function (a) {
                var lab = HL.el("label", "perm" + (a.granted ? " on" : ""));
                var box = HL.el("input");
                box.type = "checkbox";
                box.checked = a.granted;
                box.disabled = permSaving;
                box.addEventListener("change", function () {
                  if (permSaving) { box.checked = a.granted; return; }
                  var next = box.checked
                    ? granted.concat([a.key])
                    : granted.filter(function (k) { return k !== a.key; });
                  saveSkills(next, box.checked
                    ? e.name + " can now " + a.label.toLowerCase()
                    : e.name + " can no longer " + a.label.toLowerCase());
                });
                lab.appendChild(box);
                lab.appendChild(HL.el("span", null, a.label));
                // ticked but out of reach — the state that otherwise looks
                // configured and quietly does nothing
                if (a.granted && !g.allowedNow) lab.appendChild(HL.el("i", "perm-warn", "needs sign-off"));
                ul.appendChild(lab);
              });
              blk.appendChild(ul);
              permBox.appendChild(blk);
            });

            /* the floor, shown rather than hidden */
            var floor = HL.el("div", "perm-blk floor");
            var fh = HL.el("div", "perm-h");
            fh.appendChild(HL.el("b", null, "Everyone has these"));
            fh.appendChild(HL.el("span", "perm-tag", "Always on"));
            floor.appendChild(fh);
            floor.appendChild(HL.el("p", "perm-sub",
              "The basics of being useful at all. None of them can change anything a customer sees, so they can't be turned off."));
            var fl = HL.el("div", "perm-list");
            p.shared.forEach(function (a) {
              var lab = HL.el("label", "perm locked");
              var box = HL.el("input");
              box.type = "checkbox"; box.checked = true; box.disabled = true;
              lab.appendChild(box);
              lab.appendChild(HL.el("span", null, a.label));
              fl.appendChild(lab);
            });
            floor.appendChild(fl);
            permBox.appendChild(floor);

            var foot = HL.el("div", "perm-foot");
            foot.appendChild(HL.el("span", "fine",
              p.grantedCount + " of " + (p.grantedCount + (p.groups.reduce(function (n, g) {
                return n + g.abilities.filter(function (a) { return !a.granted; }).length;
              }, 0))) + " optional skills on"
              + (p.customised ? " · changed from the preset" : " · still on the preset")));
            if (p.customised) {
              var rst = HL.el("button", "btn ghost sm", "Reset to preset");
              rst.type = "button";
              rst.addEventListener("click", function () {
                saveSkills(null, e.name + "'s skills reset to the preset");
              });
              foot.appendChild(rst);
            }
            permBox.appendChild(foot);
          }).catch(function () {
            permBox.innerHTML = "";
            permBox.appendChild(HL.el("p", "dim pad-sm", "Couldn't load permissions."));
          });
        }
        paintPerms();

        /* ---- D. results — only once there are any ----
           This used to render five zeros under a heading. An employee you
           switched on yesterday has nothing to measure, and a panel of
           zeros reads as "it did nothing" rather than "nothing has happened
           yet" — so the section stays out of the page until it has
           something, and the footnote at the bottom says it's missing. */
        var perfSec = HL.el("section", "dash-sec");
        perfSec.hidden = true;
        var pbox = HL.el("div");
        perfSec.appendChild(pbox);
        root.appendChild(perfSec);

        var wants = [HL.api("/api/stats?days=30")];
        wants.push(e.id === "social" ? HL.api("/api/posts") : Promise.resolve(null));
        wants.push(e.id === "sales" ? HL.api("/api/leads") : Promise.resolve(null));
        wants.push(e.id === "web" ? HL.api("/api/website") : Promise.resolve(null));
        // competitor research is read through /api/insights, not a
        // /api/competitors GET — that route is POST-only
        wants.push(e.id === "manager"
          ? HL.api("/api/insights").then(function (d) { return d.competitors || []; }).catch(function () { return []; })
          : Promise.resolve(null));

        Promise.all(wants).then(function (r) {
          var perf = perfFor(e, { stats: r[0], posts: r[1], leads: r[2], website: r[3], competitors: r[4] });
          // A row counts as something to show when it isn't a zero or a "no".
          var worth = (perf.rows || []).filter(function (row) {
            var v = row.value;
            if (typeof v === "number") return v > 0;
            return v != null && v !== "" && v !== "None" && v !== "No";
          });
          if (!worth.length) {
            notTracked.push(e.name + "'s results — nothing measurable has happened yet");
            paintFootnote();
            return;
          }
          perfSec.hidden = false;
          perfSec.insertBefore(sectionHead("Results", "Counted from real records."), pbox);
          var grid = HL.el("div", "perf-grid");
          perf.rows.forEach(function (row) {
            var cell = HL.el("div", "perf" + (row.tone ? " " + row.tone : ""));
            cell.appendChild(HL.el("b", null, String(row.value)));
            cell.appendChild(HL.el("span", null, row.label));
            if (row.note) cell.appendChild(HL.el("i", null, row.note));
            grid.appendChild(cell);
          });
          pbox.appendChild(grid);
          if (perf.missing) pbox.appendChild(HL.el("p", "fine", perf.missing));
        }).catch(function () { /* the footnote already covers an absent section */ });

        /* ---- C. recent activity — only once there is any ---- */
        var actSec = HL.el("section", "dash-sec");
        actSec.hidden = true;
        var abox = HL.el("div");
        actSec.appendChild(abox);
        root.appendChild(actSec);

        HL.api("/api/activity").then(function (log) {
          var types = EMP_ACTIVITY[e.id] || [];
          var rows = (log || []).filter(function (a) { return types.indexOf(a.type) >= 0; }).slice(0, 8);
          if (!rows.length) {
            notTracked.push("anything " + e.name + " has done — nothing has reached the activity log");
            paintFootnote();
            return;
          }
          actSec.hidden = false;
          actSec.insertBefore(sectionHead("Recent activity", "Grouped by subject, not signed by employee."), abox);
          var list = HL.el("div", "act-list");
          rows.forEach(function (a) {
            var row = HL.el("div", "act");
            row.appendChild(HL.el("span", "act-dot " + (a.type || "")));
            var body = HL.el("div", "act-body");
            body.appendChild(HL.el("span", "act-msg", a.message));
            body.appendChild(HL.el("span", "act-when", timeAgo(a.at)));
            row.appendChild(body);
            list.appendChild(row);
          });
          abox.appendChild(list);
          abox.appendChild(HL.el("p", "fine",
            "The activity log doesn't record which employee did something — the name only appears inside the " +
            "sentence — so this is a close match, not a signed record."));
        }).catch(function () { /* the footnote already covers an absent section */ });

        /* ---- the conversation ----
           The chat panel draws its own header with its own Start fresh
           button, so this section doesn't put a second one above it. */
        var chatSec = HL.el("section", "dash-sec");
        chatSec.appendChild(HL.buildChat({
          tall: true,
          employee: e.id,
          title: "Talk to " + e.name,
          hint: e.role + " — tell it what you need and it does the work",
          greet: EMP_GREET[e.id] || e.description,
          chips: EMP_CHIPS[e.id] || [],
          placeholder: "Tell " + e.name + " what you need…",
        }));
        root.appendChild(chatSec);

        /* ---- the one honest line about what isn't here ---- */
        var foot = HL.el("p", "fine empo-foot");
        root.appendChild(foot);
        function paintFootnote() {
          foot.textContent = "Not shown because HarperLinks doesn't record it yet: " + notTracked.join("; ") + ".";
        }
        paintFootnote();

        return root;
      });
    },
  };

  /* ================= AUTOMATIONS =================
     Redesigned around one plain sentence: "when THIS happens, your team
     does THAT." Every label below is human words for the engine's real
     trigger/action ids (the ids still come from /api/workflow-options, so
     nothing here can offer a step the server can't run). */
  var AU_ICON = {
    lead: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg>',
    won: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
    calx: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M10 13l4 4M14 13l-4 4"/></svg>',
    post: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3.5"/></svg>',
    web: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6z"/><path d="M9 10h6M9 14h6"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20h4"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>',
    reply: '<svg viewBox="0 0 24 24"><path d="M10 8L5 12l5 4"/><path d="M5 12h9a5 5 0 0 1 5 5v1"/></svg>',
    img: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M5 17l5-4 4 3 2-2 3 3"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-7-6 16-3-6z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L12 6.3"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    sms: '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2.4"/><path d="M11 18h2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/></svg>',
  };
  var AU_TRIG = {
    "lead.created":          { t: "Someone sends an enquiry", d: "A new customer or lead lands in your Customers list", i: "lead" },
    "lead.won":              { t: "You win a job", d: "A customer is marked as won", i: "won" },
    "appointment.booked":    { t: "Someone books in", d: "A new appointment is made", i: "cal" },
    "appointment.cancelled": { t: "A booking is cancelled", d: "An appointment gets cancelled", i: "calx" },
    "post.published":        { t: "A post goes live", d: "One of your social posts is published", i: "post" },
    "website.ingested":      { t: "Your website changes", d: "Your team re-reads the website and learns something new", i: "web" },
  };
  var AU_ACT = {
    draft_reply:       { t: "Write a reply to the customer", d: "Saved on their record — you send it", i: "reply" },
    create_followup:   { t: "Remind you to follow up", d: "A reminder for tomorrow, on their record or your task list", i: "bell", note: "What should the reminder say? (optional)" },
    draft_social_post: { t: "Write a social post about it", d: "Saved as a draft for you to check first", i: "pen" },
    generate_image:    { t: "Design an image for the post", d: "A branded picture to go with it", i: "img" },
    publish_everywhere:{ t: "Post it to all your social accounts", d: "Goes live straight away — no check step", i: "send", warn: true },
    log_note:          { t: "Add a note to your activity feed", d: "So you can see it happened", i: "note", note: "What should the note say? (optional)" },
    send_sms:          { t: "Send a text message", d: "Needs Twilio connected first", i: "sms", note: "The message to send" },
    send_email:        { t: "Send an email", d: "Needs email connected first", i: "mail", note: "The message to send" },
  };
  function auAct(id, options) {
    if (AU_ACT[id]) return AU_ACT[id];
    var def = (options.actions || []).find(function (a) { return a.id === id; }) || { label: id };
    return { t: def.label.replace(/^Send the event to /, "Send it to "), d: "Passes the details on to your connected tool", i: "link" };
  }
  function auIcon(k) { return '<span class="au-ic">' + (AU_ICON[k] || AU_ICON.note) + "</span>"; }

  var AU_RECIPES = [
    { name: "Reply to every new enquiry", why: "Flynn writes a reply and reminds you to follow up — nobody waits.", trigger: "lead.created", actions: ["draft_reply", "create_followup"] },
    { name: "Shout about a win", why: "Sage turns a won job into a post with a picture, ready to check.", trigger: "lead.won", actions: ["draft_social_post", "generate_image"] },
    { name: "Confirm every booking", why: "A reminder lands on your list the moment someone books.", trigger: "appointment.booked", actions: ["create_followup", "log_note"] },
    { name: "Win back a cancellation", why: "A follow-up reminder so a cancelled booking gets rebooked.", trigger: "appointment.cancelled", actions: ["create_followup"] },
    { name: "Tell people the site changed", why: "A post drafted whenever your website is updated.", trigger: "website.ingested", actions: ["draft_social_post"] },
  ];

  var AU_SHORT = {
    draft_reply: "writes a reply", create_followup: "reminds you to follow up",
    draft_social_post: "writes a post about it", generate_image: "designs an image",
    publish_everywhere: "posts it everywhere", log_note: "adds a note to your feed",
    send_sms: "sends a text", send_email: "sends an email",
  };
  HL.pages.automations = {
    title: "Automations",
    render: function () {
      return Promise.all([
        HL.api("/api/workflows"), HL.api("/api/workflow-options"),
        HL.api("/api/employees").catch(function () { return []; }),
      ]).then(function (res) {
        var workflows = res[0], options = res[1], emps = res[2] || [];
        var staff = options.staff || {};
        var empById = {};
        emps.forEach(function (e) { empById[e.id] = e; });
        var validT = {}, validA = {};
        (options.triggers || []).forEach(function (t) { validT[t.id] = t; });
        (options.actions || []).forEach(function (a) { validA[a.id] = a; });
        function trigT(id) { return (AU_TRIG[id] || { t: (validT[id] || {}).label || id }).t; }
        function short(id) {
          if (AU_SHORT[id]) return AU_SHORT[id];
          return auAct(id, options).t.replace(/^Send it to /, "sends it to ").toLowerCase();
        }
        /* "When someone books in, Flynn reminds you to follow up and adds a note to your feed." */
        function sentence(trigger, actions) {
          var parts = [], lastWho = null;
          actions.forEach(function (a) {
            var e = empById[staff[a.type]];
            var nm = e ? e.name : "";
            parts.push((nm && nm !== lastWho ? nm + " " : "") + short(a.type).replace(/s /, nm ? "s " : "s ") );
            lastWho = nm;
          });
          var tail = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0] || "";
          return "When " + trigT(trigger).charAt(0).toLowerCase() + trigT(trigger).slice(1) + ", " + tail + ".";
        }
        function offFor(actions) {
          var out = [];
          actions.forEach(function (a) { var e = empById[staff[a.type]]; if (e && e.enabled === false && out.indexOf(e.name) < 0) out.push(e.name); });
          return out;
        }

        /* Dec 12: an animated preview of what an automation does. The trigger
           lands, then each step lights up in turn with the teammate doing it,
           and it ends on a tick. Plays again every time it is opened. */
        function preview(trigger, actions) {
          var pv = HL.el("div", "au2-pv");
          var t = HL.el("div", "au2-pv-step trig");
          t.innerHTML = auIcon((AU_TRIG[trigger] || {}).i) + "<span>" + HL.esc(trigT(trigger)) + "</span>";
          pv.appendChild(t);
          actions.forEach(function (a) {
            pv.appendChild(HL.el("i", "au2-pv-line"));
            var e = empById[staff[a.type]];
            var st = HL.el("div", "au2-pv-step");
            st.innerHTML = '<span class="au2-pv-face">' + (HL.botFace ? HL.botFace(e ? e.id : undefined) : "") + "</span><span>" +
              (e ? "<b>" + HL.esc(e.name) + "</b> " : "") + HL.esc(short(a.type)) + "</span>";
            pv.appendChild(st);
          });
          pv.appendChild(HL.el("i", "au2-pv-line"));
          var done = HL.el("div", "au2-pv-step done");
          done.innerHTML = '<span class="au2-pv-tick">\u2713</span><span>Done, on its own</span>';
          pv.appendChild(done);
          [].forEach.call(pv.children, function (c, i) { c.style.animationDelay = (i * 0.32) + "s"; });
          return pv;
        }
        function previewBtn(host, trigger, actions) {
          var b = HL.el("button", "au2-pv-btn", "Preview");
          b.type = "button";
          b.addEventListener("click", function (e) {
            e.stopPropagation();
            var open = host.nextSibling && host.nextSibling.classList && host.nextSibling.classList.contains("au2-pv");
            if (open) { host.parentNode.removeChild(host.nextSibling); b.textContent = "Preview"; return; }
            host.parentNode.insertBefore(preview(trigger, actions), host.nextSibling);
            b.textContent = "Hide";
          });
          return b;
        }

        var root = HL.el("div", "au2");

        var head = HL.el("div", "au2-head");
        var hl = HL.el("div");
        hl.appendChild(HL.el("p", null, "Jobs your AI team does on its own, every time something happens."));
        head.appendChild(hl);
        var newBtn = HL.el("button", "btn", "New");
        newBtn.addEventListener("click", function () { builder(null); });
        head.appendChild(newBtn);
        root.appendChild(head);

        var ask = HL.el("form", "au2-ask");
        var askIn = HL.input("Describe one and your team will set it up…");
        askIn.className = "au2-ask-in";
        var askGo = HL.el("button", "au2-ask-go");
        askGo.type = "submit"; askGo.setAttribute("aria-label", "Set it up");
        askGo.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
        ask.appendChild(askIn); ask.appendChild(askGo);
        ask.addEventListener("submit", function (e) {
          e.preventDefault();
          var v = askIn.value.trim();
          if (!v) { askIn.focus(); return; }
          askIn.value = "";
          if (HL.askAssistant) HL.askAssistant("Set up an automation for me: " + v + ". Build it, switch it on, then test it and tell me in plain words what it does.");
        });
        root.appendChild(ask);

        if (workflows.length) {
          root.appendChild(HL.el("div", "au2-label", "Yours"));
          var box = HL.el("div", "au2-group");
          workflows.forEach(function (wf) { box.appendChild(row(wf)); });
          root.appendChild(box);
        }

        var have = {};
        workflows.forEach(function (w) { have[w.name] = 1; have[w.trigger + "|" + w.actions.map(function (a) { return a.type; }).join(",")] = 1; });
        var recipes = AU_RECIPES.filter(function (r) {
          return validT[r.trigger] && r.actions.every(function (a) { return validA[a]; }) && !have[r.name] && !have[r.trigger + "|" + r.actions.join(",")];
        });
        if (recipes.length) {
          root.appendChild(HL.el("div", "au2-label", workflows.length ? "Suggested" : "Start with one"));
          var g2 = HL.el("div", "au2-group");
          recipes.forEach(function (r) {
            var acts = r.actions.map(function (a) { return { type: a }; });
            var it = HL.el("div", "au2-row");
            it.innerHTML = auIcon((AU_TRIG[r.trigger] || {}).i) +
              '<div class="au2-txt"><b>' + HL.esc(r.name) + "</b><span>" + HL.esc(sentence(r.trigger, acts)) + "</span></div>";
            it.appendChild(previewBtn(it, r.trigger, acts));
            var add = HL.el("button", "au2-add", "Add");
            add.addEventListener("click", function () {
              add.disabled = true;
              HL.post("/api/workflows", { name: r.name, trigger: r.trigger, enabled: true, actions: acts })
                .then(function () { HL.toast(r.name + " is on"); HL.navigate(); })
                .catch(function (err) { add.disabled = false; HL.toast(err.message || "Couldn't add that one.", true); });
            });
            it.appendChild(add);
            g2.appendChild(it);
          });
          root.appendChild(g2);
        }

        function row(wf) {
          var it = HL.el("div", "au2-row mine" + (wf.enabled ? "" : " off"));
          var off = offFor(wf.actions);
          var runs = wf.runs || [];
          var sub = sentence(wf.trigger, wf.actions);
          it.innerHTML = auIcon((AU_TRIG[wf.trigger] || {}).i) +
            '<div class="au2-txt"><b>' + HL.esc(wf.name) + "</b><span>" + HL.esc(sub) + "</span>" +
            (off.length && wf.enabled ? '<em class="au2-warn">' + HL.esc(off.join(" and ")) + (off.length > 1 ? " are" : " is") + ' off — <a href="#/employees">switch on</a></em>'
              : runs.length ? '<em>Ran ' + runs.length + "× · last " + HL.esc(HL.fmtWhen(runs[runs.length - 1].at)) + "</em>" : "") +
            "</div>";
          var tools = HL.el("div", "au2-tools");
          tools.appendChild(previewBtn(it, wf.trigger, wf.actions));
          var more = HL.el("button", "au2-more");
          more.type = "button"; more.setAttribute("aria-label", "More");
          more.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
          var menu = HL.el("div", "au2-menu");
          [["Try it now", function () {
              if (!confirm("Run “" + wf.name + "” once now, using your latest customer?")) return;
              HL.post("/api/workflows/" + wf.id + "/test", {}).then(function (upd) {
                var r = (upd.runs || [])[(upd.runs || []).length - 1];
                var res = (r && r.results) || [];
                var okN = res.filter(function (x) { return x.ok; }).length;
                HL.toast(res.length ? okN + " of " + res.length + " steps worked" + (okN < res.length ? " — " + (res.find(function (x) { return !x.ok; }).error || "") : "") : "Nothing to act on yet", okN < res.length);
                HL.navigate();
              });
            }],
           ["Change", function () { builder(wf); }],
           ["Delete", function () {
              if (!confirm("Delete “" + wf.name + "”? Pause it instead if you might want it back.")) return;
              HL.api("/api/workflows/" + wf.id, { method: "DELETE" }).then(function () { HL.toast("Deleted"); HL.navigate(); });
            }, "danger"]].forEach(function (m) {
            var b = HL.el("button", m[2] || "", m[0]);
            b.type = "button";
            b.addEventListener("click", function (e) { e.stopPropagation(); menu.classList.remove("open"); m[1](); });
            menu.appendChild(b);
          });
          more.addEventListener("click", function (e) {
            e.stopPropagation();
            document.querySelectorAll(".au2-menu.open").forEach(function (x) { if (x !== menu) x.classList.remove("open"); });
            menu.classList.toggle("open");
          });
          tools.appendChild(more); tools.appendChild(menu);
          tools.appendChild(HL.switchEl(wf.enabled, function (on) {
            HL.post("/api/workflows/" + wf.id, { enabled: on }, "PATCH").then(function () {
              it.classList.toggle("off", !on); HL.toast(wf.name + (on ? " is on" : " is paused"));
            });
          }));
          it.appendChild(tools);
          it.querySelector(".au2-txt").addEventListener("click", function () { builder(wf); });
          return it;
        }
        if (!window.__au2MenuCloser) {
          window.__au2MenuCloser = true;
          document.addEventListener("click", function () {
            document.querySelectorAll(".au2-menu.open").forEach(function (x) { x.classList.remove("open"); });
          });
        }

        /* builder: two plain lists and a name */
        function builder(wf) {
          var body = HL.el("div", "au2-b");
          var trig = wf ? wf.trigger : null;
          var picked = wf ? wf.actions.map(function (a) { return { type: a.type, note: a.note || "" }; }) : [];
          var nameTouched = !!wf;

          body.appendChild(HL.el("div", "au2-b-l", "When"));
          var tl = HL.el("div", "au2-group au2-pick");
          (options.triggers || []).forEach(function (t) {
            var m = AU_TRIG[t.id] || { t: t.label, i: "note" };
            var b = HL.el("button", "au2-opt" + (trig === t.id ? " on" : ""));
            b.type = "button";
            b.innerHTML = auIcon(m.i) + "<span>" + HL.esc(m.t) + '</span><i class="au2-tick"></i>';
            b.addEventListener("click", function () {
              trig = t.id;
              tl.querySelectorAll(".au2-opt").forEach(function (x) { x.classList.toggle("on", x === b); });
              autoName();
            });
            tl.appendChild(b);
          });
          body.appendChild(tl);

          body.appendChild(HL.el("div", "au2-b-l", "Then your team"));
          var al = HL.el("div", "au2-group au2-pick");
          (options.actions || []).forEach(function (a) {
            var m = auAct(a.id, options);
            var e = empById[staff[a.id]];
            var b = HL.el("button", "au2-opt multi");
            b.type = "button";
            function sync() {
              var k = picked.findIndex(function (p) { return p.type === a.id; });
              b.classList.toggle("on", k >= 0);
              b.querySelector(".au2-tick").textContent = k >= 0 ? String(k + 1) : "";
            }
            b.innerHTML = auIcon(m.i) + "<span>" + HL.esc(m.t) +
              (e ? '<small>' + HL.esc(e.name) + "</small>" : "") +
              (a.local === false ? '<small class="au2-need">needs ' + HL.esc(a.needs || "connecting") + "</small>" : "") +
              '</span><i class="au2-tick"></i>';
            b.addEventListener("click", function () {
              var k = picked.findIndex(function (p) { return p.type === a.id; });
              if (k >= 0) picked.splice(k, 1); else picked.push({ type: a.id, note: "" });
              al.querySelectorAll(".au2-opt").forEach(function (x) { if (x._sync) x._sync(); });
              autoName();
            });
            b._sync = sync;
            al.appendChild(b);
            sync();
          });
          body.appendChild(al);

          body.appendChild(HL.el("div", "au2-b-l", "Name"));
          var name = HL.input("e.g. Reply to every new enquiry", wf ? wf.name : "");
          name.addEventListener("input", function () { nameTouched = true; });
          body.appendChild(name);
          function autoName() {
            if (nameTouched || !trig) return;
            name.value = trigT(trig);
          }

          HL.modal(wf ? "Change automation" : "New automation", body, function () {
            if (!trig) { HL.toast("Pick what starts it", true); return true; }
            if (!picked.length) { HL.toast("Pick at least one thing for your team to do", true); return true; }
            var payload = {
              name: name.value.trim() || trigT(trig),
              trigger: trig,
              actions: picked.map(function (p) { return { type: p.type, note: (p.note || "").trim() || undefined }; }),
            };
            var req = wf ? HL.post("/api/workflows/" + wf.id, payload, "PATCH") : HL.post("/api/workflows", payload);
            return req.then(function () { HL.toast(wf ? "Saved" : "It's on"); HL.navigate(); });
          }, wf ? "Save" : "Turn it on");
          HL.$("modal").classList.add("au-modal");
        }

        return root;
      });
    },
  };

  /* ================= CRM ================= */
  // The stored status ids. These never change with the business type — only
  // what they're called on screen does, so switching trade re-labels the
  // board without touching a single record.
  var LEAD_STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];
  /* ======================================================================
     CUSTOMERS — a CRM over the existing lead records.

     #/crm?tab=overview | contacts | pipeline | followups | activity

     Everything here reads and writes `leads.json`, the store this app has
     always used. The seven stages were already in the backend
     (LEAD_STATUSES) and are the seven pipeline columns.
  ====================================================================== */
  var CRM_TABS = [
    { id: "overview", label: "Overview" },
    { id: "contacts", label: "All Contacts" },
    { id: "companies", label: "Companies" },
    { id: "pipeline", label: "Pipeline" },
    { id: "followups", label: "Follow-ups" },
    { id: "activity", label: "Activity" },
  ];
  var STAGE_LABEL = {
    new: "New", contacted: "Contacted", qualified: "Qualified",
    proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost",
  };
  var OPEN_STAGES = ["new", "contacted", "qualified", "proposal", "negotiation"];
  var PRIORITIES = ["low", "medium", "high", "urgent"];
  var PERIODS = [
    { id: "7", label: "7 days", days: 7 },
    { id: "30", label: "30 days", days: 30 },
    { id: "90", label: "90 days", days: 90 },
    { id: "all", label: "All time", days: null },
  ];

  function crmTab() {
    var m = (location.hash.split("?")[1] || "").match(/tab=([a-z]+)/);
    var id = m ? m[1] : "overview";
    return CRM_TABS.some(function (t) { return t.id === id; }) ? id : "overview";
  }

  function inPeriod(iso, days) {
    if (days == null) return true;
    var t = new Date(iso).getTime();
    return !isNaN(t) && t >= Date.now() - days * 86400e3;
  }

  function money(n) {
    if (n == null || !isFinite(n)) return null;
    return "A$" + Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 });
  }

  // Every follow-up across every lead, flattened with its owner attached.
  function allFollowUps(leads) {
    var out = [];
    leads.forEach(function (l) {
      (l.followUps || []).forEach(function (f) {
        out.push({ fu: f, lead: l, dueAt: new Date(f.due).getTime() });
      });
    });
    return out.sort(function (a, b) { return a.dueAt - b.dueAt; });
  }

  function fuBucket(item) {
    if (item.fu.done) return "done";
    var now = Date.now();
    var endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
    if (item.dueAt < now) return "overdue";
    if (item.dueAt <= endOfToday.getTime()) return "today";
    return "upcoming";
  }

  function initials(name) {
    return String(name || "?").trim().split(/\s+/).slice(0, 2)
      .map(function (w) { return w.charAt(0).toUpperCase(); }).join("");
  }

  function crmDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "—";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  /* ======================================================================
     METRIC DRILL-DOWN

     Every number on the Overview is clickable and opens the records behind
     it. The point is answerability: "7 open" is a claim, and the panel is
     where you check it.

     The motion is deliberate rather than decorative — the panel eases in,
     then the rows arrive on a stagger, so your eye lands on the first one
     before the last exists. Anyone who's asked their system not to animate
     gets the same content with none of it.
  ====================================================================== */
  var STILL = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Reveal children one after another. Returns the handle so a panel closing
  // mid-stagger can stop it rather than touching detached nodes.
  function stagger(nodes, step) {
    if (STILL) { nodes.forEach(function (n) { n.classList.add("in"); }); return null; }
    var i = 0;
    var t = setInterval(function () {
      if (i >= nodes.length) { clearInterval(t); return; }
      nodes[i].classList.add("in");
      i += 1;
    }, step || 34);
    return t;
  }

  // Type a line out. Chunked rather than per-character: one character per
  // frame is slower than reading and looks like lag, not like writing.
  function typeOut(el, text, done) {
    if (STILL) { el.textContent = text; if (done) done(); return null; }
    el.textContent = "";
    el.classList.add("typing");
    var i = 0;
    var t = setInterval(function () {
      i = Math.min(text.length, i + 2);
      el.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(t);
        el.classList.remove("typing");
        if (done) done();
      }
    }, 16);
    return t;
  }

  // One centred panel, built from a spec: a headline number and a list of
  // real records under it. `rows` are already-shaped, so this knows nothing
  // about leads or follow-ups — it just renders.
  function openMetric(spec) {
    var timers = [];
    var wrap = HL.el("div", "mx-ov");
    var box = HL.el("div", "mx");
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add("in"); });

    function close() {
      timers.forEach(clearInterval);
      wrap.classList.remove("in");
      // let the fade finish before the node goes, or it vanishes mid-flight
      setTimeout(function () { wrap.remove(); }, STILL ? 0 : 200);
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    var head = HL.el("div", "mx-h");
    var ht = HL.el("div", "mx-ht");
    var kic = HL.el("div", "mx-k " + (spec.tone || ""));
    kic.appendChild(HL.el("i"));
    kic.appendChild(HL.el("span", null, spec.label));
    ht.appendChild(kic);
    ht.appendChild(HL.el("b", "mx-n", String(spec.value)));
    var sub = HL.el("span", "mx-sub");
    ht.appendChild(sub);
    head.appendChild(ht);
    var x = HL.el("button", "mx-x", "✕");
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    head.appendChild(x);
    box.appendChild(head);

    var body = HL.el("div", "mx-b");
    box.appendChild(body);

    function paintRows() {
      body.innerHTML = "";
      var rows = spec.rows();
      if (!rows.length) {
        var e = HL.el("div", "mx-empty");
        e.appendChild(HL.el("div", null, spec.empty || "Nothing here yet."));
        body.appendChild(e);
        return;
      }
      if (spec.sectionLabel) body.appendChild(HL.el("div", "mx-sec", spec.sectionLabel));
      var nodes = [];
      rows.forEach(function (r) {
        var row = HL.el("div", "mx-row");
        row.appendChild(HL.el("span", "mx-av", initials(r.title)));
        var rb = HL.el("div", "mx-rb");
        rb.appendChild(HL.el("span", "mx-rt", r.title));
        rb.appendChild(HL.el("span", "mx-rs", r.sub || ""));
        row.appendChild(rb);
        var rr = HL.el("div", "mx-rr");
        if (r.right) rr.appendChild(HL.el("span", "mx-val", r.right));
        if (r.pill) rr.appendChild(HL.el("span", "pill-st " + (r.pillTone || ""), r.pill));
        if (r.action) {
          var ab = HL.el("button", "mx-act", r.action.label);
          ab.addEventListener("click", function (ev) {
            ev.stopPropagation();
            ab.disabled = true;
            ab.textContent = "…";
            r.action.run().then(function () { paintRows(); });
          });
          rr.appendChild(ab);
        }
        row.appendChild(rr);
        if (r.open) row.addEventListener("click", function () { close(); r.open(); });
        body.appendChild(row);
        nodes.push(row);
      });
      timers.push(stagger(nodes));
    }

    // Caption first, rows just behind it — they overlap slightly so the panel
    // feels like it's filling rather than running a queue of steps.
    timers.push(typeOut(sub, spec.caption || ""));
    setTimeout(paintRows, STILL ? 0 : 90);

    if (spec.footer) {
      var f = HL.el("div", "mx-f");
      f.appendChild(HL.el("p", "fine", spec.footer.note || ""));
      var go = HL.el("button", "btn sm", spec.footer.label);
      go.addEventListener("click", function () { close(); spec.footer.run(); });
      f.appendChild(go);
      box.appendChild(f);
    }
    return { close: close };
  }

  /* ---- contact profile: everything we know, in one panel ---- */
  function openProfile(lead, reload) {
    var wrap = HL.el("div", "crm-ov");
    var panel = HL.el("div", "crm-panel");
    wrap.appendChild(panel);
    document.body.appendChild(wrap);
    function close() { wrap.remove(); }
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    function paint() {
      panel.innerHTML = "";
      var head = HL.el("div", "cp-head");
      head.appendChild(HL.el("span", "cp-av", initials(lead.name)));
      var hw = HL.el("div", "cp-hw");
      hw.appendChild(HL.el("b", null, lead.name));
      var sub = [lead.company, lead.email, lead.phone].filter(Boolean).join(" · ");
      hw.appendChild(HL.el("span", null, sub || "No contact details yet"));
      head.appendChild(hw);
      var x = HL.el("button", "cp-x", "✕");
      x.addEventListener("click", close);
      head.appendChild(x);
      panel.appendChild(head);

      // quick actions, only the ones we can genuinely do
      var qa = HL.el("div", "cp-qa");
      if (lead.email) {
        var em = HL.el("a", "btn ghost sm", "Email");
        em.href = "mailto:" + lead.email;
        qa.appendChild(em);
      }
      if (lead.phone) {
        var ph = HL.el("a", "btn ghost sm", "Call");
        ph.href = "tel:" + lead.phone;
        qa.appendChild(ph);
      }
      panel.appendChild(qa);

      // stage + value + source
      var meta = HL.el("div", "cp-meta");
      var stageSel = HL.select(LEAD_STAGES.map(function (s) {
        return { value: s, label: STAGE_LABEL[s] };
      }), lead.status);
      stageSel.className = "select";
      stageSel.addEventListener("change", function () {
        HL.post("/api/leads/" + lead.id, { status: stageSel.value }, "PATCH").then(function (l) {
          lead = l; HL.toast(lead.name + " → " + STAGE_LABEL[l.status]); paint(); reload();
        }).catch(function (e) { HL.toast(e.message, true); });
      });
      var m1 = HL.el("div", "cp-f"); m1.appendChild(HL.el("label", "fld-l", "Stage")); m1.appendChild(stageSel);
      meta.appendChild(m1);

      var valIn = HL.el("input", "input");
      valIn.type = "number"; valIn.min = "0"; valIn.placeholder = "Deal value";
      valIn.value = lead.value == null ? "" : lead.value;
      valIn.addEventListener("change", function () {
        HL.post("/api/leads/" + lead.id, { value: valIn.value === "" ? null : Number(valIn.value) }, "PATCH")
          .then(function (l) { lead = l; HL.toast("Deal value saved"); reload(); })
          .catch(function (e) { HL.toast(e.message, true); });
      });
      var m2 = HL.el("div", "cp-f"); m2.appendChild(HL.el("label", "fld-l", "Deal value")); m2.appendChild(valIn);
      meta.appendChild(m2);

      var compIn = HL.el("input", "input");
      compIn.placeholder = "Company"; compIn.value = lead.company || "";
      compIn.addEventListener("change", function () {
        HL.post("/api/leads/" + lead.id, { company: compIn.value }, "PATCH")
          .then(function (l) { lead = l; HL.toast("Saved"); reload(); });
      });
      var m3 = HL.el("div", "cp-f"); m3.appendChild(HL.el("label", "fld-l", "Company")); m3.appendChild(compIn);
      meta.appendChild(m3);

      var m4 = HL.el("div", "cp-f");
      m4.appendChild(HL.el("label", "fld-l", "Source"));
      m4.appendChild(HL.el("div", "cp-ro", lead.source || "manual"));
      meta.appendChild(m4);
      panel.appendChild(meta);

      // timeline, built from records that genuinely exist
      panel.appendChild(HL.el("h4", "cp-h", "Timeline"));
      var tl = HL.el("div", "cp-tl");
      var events = [{ at: lead.createdAt, text: "Enquiry received" + (lead.source ? " from " + lead.source : ""), kind: "new" }];
      (lead.history || []).forEach(function (h) {
        if (!h.from) return;
        events.push({ at: h.at, text: "Moved from " + (STAGE_LABEL[h.from] || h.from) + " to " + (STAGE_LABEL[h.to] || h.to), kind: "move" });
      });
      (lead.notes || []).forEach(function (n) {
        events.push({ at: n.at, text: n.text, kind: "note", by: n.by });
      });
      (lead.followUps || []).forEach(function (f) {
        if (f.completedAt) events.push({ at: f.completedAt, text: "Follow-up done: " + f.note, kind: "done" });
      });
      events.sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
      events.forEach(function (ev) {
        var row = HL.el("div", "cp-ev " + ev.kind);
        row.appendChild(HL.el("span", "cp-ev-d"));
        var b = HL.el("div", "cp-ev-b");
        b.appendChild(HL.el("span", "cp-ev-t", ev.text));
        b.appendChild(HL.el("span", "cp-ev-w", crmDate(ev.at) + (ev.by ? " · " + ev.by : "")));
        row.appendChild(b);
        tl.appendChild(row);
      });
      panel.appendChild(tl);

      // add a note
      var noteRow = HL.el("div", "cp-add");
      var noteIn = HL.el("input", "input");
      noteIn.placeholder = "Add a note…";
      var noteB = HL.el("button", "btn sm", "Add");
      noteB.addEventListener("click", function () {
        if (!noteIn.value.trim()) return;
        HL.post("/api/leads/" + lead.id, { note: noteIn.value.trim() }, "PATCH").then(function (l) {
          lead = l; noteIn.value = ""; paint(); reload();
        });
      });
      noteRow.appendChild(noteIn); noteRow.appendChild(noteB);
      panel.appendChild(noteRow);

      // follow-ups
      panel.appendChild(HL.el("h4", "cp-h", "Follow-ups"));
      var fl = HL.el("div", "cp-fus");
      (lead.followUps || []).slice().sort(function (a, b) { return new Date(a.due) - new Date(b.due); })
        .forEach(function (f) {
          var row = HL.el("div", "cp-fu" + (f.done ? " done" : (new Date(f.due) < new Date() ? " over" : "")));
          var cb = HL.el("button", "cp-fu-tick", f.done ? "✓" : "");
          cb.addEventListener("click", function () {
            HL.post("/api/leads/" + lead.id + "/followups/" + f.id, { done: !f.done }, "PATCH")
              .then(function () { return HL.api("/api/leads"); })
              .then(function (ls) { lead = ls.filter(function (x) { return x.id === lead.id; })[0] || lead; paint(); reload(); });
          });
          row.appendChild(cb);
          var fb = HL.el("div", "cp-fu-b");
          fb.appendChild(HL.el("span", null, f.note));
          fb.appendChild(HL.el("span", "cp-fu-w", crmDate(f.due) + " · " + (f.priority || "medium")));
          row.appendChild(fb);
          var del = HL.el("button", "cp-x sm", "✕");
          del.addEventListener("click", function () {
            HL.post("/api/leads/" + lead.id + "/followups/" + f.id, {}, "DELETE")
              .then(function () { return HL.api("/api/leads"); })
              .then(function (ls) { lead = ls.filter(function (x) { return x.id === lead.id; })[0] || lead; paint(); reload(); });
          });
          row.appendChild(del);
          fl.appendChild(row);
        });
      if (!(lead.followUps || []).length) fl.appendChild(HL.el("p", "dim pad-sm", "Nothing scheduled."));
      panel.appendChild(fl);

      var addFu = HL.el("div", "cp-add");
      var fuNote = HL.el("input", "input"); fuNote.placeholder = "Follow up about…";
      var fuDate = HL.el("input", "input"); fuDate.type = "date";
      var fuPri = HL.select(PRIORITIES.map(function (p) { return { value: p, label: p }; }), "medium");
      fuPri.className = "select";
      var fuB = HL.el("button", "btn sm", "Set");
      fuB.addEventListener("click", function () {
        if (!fuDate.value) return HL.toast("Pick a date", true);
        HL.post("/api/leads/" + lead.id + "/followups", {
          note: fuNote.value.trim() || "Follow up", due: new Date(fuDate.value).toISOString(), priority: fuPri.value,
        }).then(function () { return HL.api("/api/leads"); })
          .then(function (ls) {
            lead = ls.filter(function (x) { return x.id === lead.id; })[0] || lead;
            fuNote.value = ""; fuDate.value = ""; paint(); reload(); HL.toast("Follow-up set");
          }).catch(function (e) { HL.toast(e.message, true); });
      });
      [fuNote, fuDate, fuPri, fuB].forEach(function (n) { addFu.appendChild(n); });
      panel.appendChild(addFu);
    }
    paint();
  }

  /* ---- new contact / enquiry ---- */
  function newLeadModal(leads, done) {
    var wrap = HL.el("div", "crm-ov");
    var box = HL.el("div", "crm-modal");
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    function close() { wrap.remove(); }
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    box.appendChild(HL.el("h3", "soc-h", "New enquiry"));
    var grid = HL.el("div", "brand-grid");
    var F = {};
    [["name", "Name", "text"], ["email", "Email", "email"], ["phone", "Phone", "tel"],
     ["company", "Company", "text"], ["value", "Estimated value", "number"], ["source", "Source", "text"]]
      .forEach(function (f) {
        var d = HL.el("div", "fld");
        d.appendChild(HL.el("label", "fld-l", f[1]));
        var i = HL.el("input", "input"); i.type = f[2];
        if (f[0] === "source") i.placeholder = "website, referral, instagram…";
        d.appendChild(i); grid.appendChild(d); F[f[0]] = i;
      });
    var dI = HL.el("div", "fld wide");
    dI.appendChild(HL.el("label", "fld-l", "What they're after"));
    var ta = document.createElement("textarea"); ta.className = "input"; ta.rows = 3;
    dI.appendChild(ta); grid.appendChild(dI); F.interest = ta;
    box.appendChild(grid);

    var dupe = HL.el("p", "fine");
    box.appendChild(dupe);
    function checkDupe() {
      var e = F.email.value.trim().toLowerCase(), p = F.phone.value.trim();
      var hit = leads.filter(function (l) {
        return (e && String(l.email || "").toLowerCase() === e) || (p && String(l.phone || "") === p);
      })[0];
      dupe.textContent = hit ? "Heads up: " + hit.name + " already has that email or phone." : "";
      dupe.className = hit ? "fine warnline" : "fine";
    }
    F.email.addEventListener("blur", checkDupe);
    F.phone.addEventListener("blur", checkDupe);

    var bar = HL.el("div", "studio-acts");
    var cancel = HL.el("button", "btn ghost", "Cancel");
    cancel.addEventListener("click", close);
    bar.appendChild(cancel);
    var save = HL.el("button", "btn", "Create enquiry");
    save.addEventListener("click", function () {
      if (!F.name.value.trim()) return HL.toast("A name is needed", true);
      HL.post("/api/leads", {
        name: F.name.value.trim(), email: F.email.value.trim(), phone: F.phone.value.trim(),
        company: F.company.value.trim(), interest: ta.value.trim(),
        source: F.source.value.trim() || "manual",
        value: F.value.value === "" ? null : Number(F.value.value),
      }).then(function () { close(); HL.toast("Enquiry created"); done(); })
        .catch(function (e) { HL.toast(e.message, true); });
    });
    bar.appendChild(save);
    box.appendChild(bar);
  }

  HL.pages.crm = {
    title: function () { return HL.word("customers", "Customers"); },
    render: function () {
      return Promise.all([HL.api("/api/leads"), HL.api("/api/activity").catch(function () { return []; })])
        .then(function (res) {
          var leads = res[0], log = res[1];
          var root = HL.el("div", "soc crm");
          var period = "30";

          var head = HL.el("div", "soc-head");
          var ht = HL.el("div");
          ht.appendChild(HL.el("h2", null, HL.word("customers", "Customers")));
          ht.appendChild(HL.el("p", null, "Manage your leads, customers and relationships in one place."));
          head.appendChild(ht);
          var mk = HL.el("button", "btn", "New enquiry");
          mk.addEventListener("click", function () { newLeadModal(leads, reload); });
          head.appendChild(mk);
          root.appendChild(head);

          var nav = HL.el("div", "soc-tabs");
          root.appendChild(nav);
          var pane = HL.el("div");
          root.appendChild(pane);

          var current = crmTab();
          function reload() {
            return HL.api("/api/leads").then(function (l) { leads = l; paint(current); });
          }
          function show(id) {
            var want = "#/crm" + (id === "overview" ? "" : "?tab=" + id);
            if (location.hash !== want) { suppress = true; location.hash = want; }
            paint(id);
          }
          var suppress = false;
          window.addEventListener("hashchange", function onH() {
            if (!root.isConnected) return;   // parked by the router; it may come back, so keep listening
            if (suppress) { suppress = false; return; }
            var t = crmTab(); if (t !== current) paint(t);
          });

          function paint(id) {
            current = id;
            Array.prototype.forEach.call(nav.children, function (c) { c.classList.toggle("on", c.dataset.tab === id); });
            pane.innerHTML = "";
            if (id === "overview") pane.appendChild(viewOverview());
            else if (id === "contacts") pane.appendChild(viewContacts());
            else if (id === "companies") pane.appendChild(viewCompanies());
            else if (id === "pipeline") pane.appendChild(viewPipeline());
            else if (id === "followups") pane.appendChild(viewFollowups());
            else if (id === "activity") pane.appendChild(viewActivity());
          }

          /* ---- overview ---- */
          function viewOverview() {
            var v = HL.el("div", "soc-pane");
            var days = PERIODS.filter(function (p) { return p.id === period; })[0].days;
            var inRange = leads.filter(function (l) { return inPeriod(l.createdAt, days); });
            var open = leads.filter(function (l) { return OPEN_STAGES.indexOf(l.status) >= 0; });
            var won = leads.filter(function (l) { return l.status === "won"; });
            var fus = allFollowUps(leads).filter(function (f) { return !f.fu.done; });
            var outstanding = fus.filter(function (f) { return fuBucket(f) !== "upcoming"; }).length;
            var closed = leads.filter(function (l) { return l.status === "won" || l.status === "lost"; }).length;
            // Summed here because the Won drill-down quotes it too, and the
            // two must never disagree about what has been won.
            var wonValue = won.filter(function (l) { return l.value != null; })
              .reduce(function (a, l) { return a + l.value; }, 0);

            var sel = HL.el("div", "crm-period");
            PERIODS.forEach(function (p) {
              var b = HL.el("button", "act-tab" + (p.id === period ? " on" : ""), p.label);
              b.addEventListener("click", function () { period = p.id; paint("overview"); });
              sel.appendChild(b);
            });
            v.appendChild(sel);

            // One record, shaped for the drill-down list.
            function leadRow(l) {
              return {
                title: l.name,
                sub: [l.company, l.email || l.phone].filter(Boolean).join(" · ") ||
                     (l.interest ? l.interest.slice(0, 60) : "No contact details yet"),
                right: l.value != null ? money(l.value) : "",
                pill: STAGE_LABEL[l.status] || l.status,
                pillTone: l.status,
                open: function () { openProfile(l, reload); },
              };
            }
            function byNewest(a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }
            function plural(n, one, many) { return n === 1 ? one : many; }

            var periodWord = PERIODS.filter(function (p) { return p.id === period; })[0].label.toLowerCase();

            // Each card is a question and the panel is the answer. The caption
            // is written in full sentences on purpose — it's the one place the
            // page explains how a number was arrived at.
            var METRICS = [
              {
                l: "Contacts", n: leads.length, note: "everyone on file", tone: "blue",
                caption: leads.length
                  ? "Everyone on file, newest first — " + leads.length + " in total."
                  : "Nobody on file yet.",
                empty: "No contacts yet. Enquiries from your website land here automatically, and you can add one by hand.",
                rows: function () { return leads.slice().sort(byNewest).map(leadRow); },
                footer: { label: "All contacts", note: "Search and filter the full list", run: function () { show("contacts"); } },
              },
              {
                l: "New leads", n: inRange.length, note: "in this period", tone: "violet",
                caption: inRange.length
                  ? inRange.length + " " + plural(inRange.length, "enquiry", "enquiries") + " arrived in the last " + periodWord + "."
                  : "No new enquiries in the last " + periodWord + ".",
                empty: "Nothing arrived in this period. Try a longer window.",
                rows: function () {
                  var days = PERIODS.filter(function (p) { return p.id === period; })[0].days;
                  return leads.filter(function (l) { return inPeriod(l.createdAt, days); }).sort(byNewest).map(leadRow);
                },
                footer: { label: "All contacts", run: function () { show("contacts"); } },
              },
              {
                l: "Open", n: open.length, note: "being worked on", tone: "blue",
                caption: open.length
                  ? open.length + " " + plural(open.length, "enquiry is", "enquiries are") + " still in play — won and lost are excluded."
                  : "Nothing open. Every enquiry has been won or lost.",
                empty: "No open enquiries.",
                rows: function () {
                  return leads.filter(function (l) { return OPEN_STAGES.indexOf(l.status) >= 0; })
                    .sort(byNewest).map(leadRow);
                },
                footer: { label: "Open the pipeline", note: "Drag to move a stage", run: function () { show("pipeline"); } },
              },
              {
                l: "Won", n: won.length, note: "converted", tone: won.length ? "ok" : "blue",
                caption: won.length
                  ? won.length + " " + plural(won.length, "enquiry has", "enquiries have") + " been won" +
                    (wonValue ? ", worth " + money(wonValue) + " in recorded value." : ". No deal values recorded on them.")
                  : "Nothing won yet.",
                empty: "No won enquiries yet. Move one to Won on the pipeline and it'll show up here.",
                rows: function () {
                  return leads.filter(function (l) { return l.status === "won"; }).sort(byNewest).map(leadRow);
                },
                footer: { label: "Open the pipeline", run: function () { show("pipeline"); } },
              },
              {
                l: "Conversion", n: closed ? Math.round((won.length / closed) * 100) + "%" : "—",
                note: closed ? "of closed enquiries" : "nothing closed yet",
                tone: closed && won.length ? "ok" : "blue",
                caption: closed
                  ? won.length + " won out of " + closed + " closed. Open enquiries are left out — counting them would drag the rate down for work still in progress."
                  : "Nothing has closed yet, so there's no rate to report.",
                empty: "Nothing has been won or lost yet, so there's no conversion rate to show.",
                sectionLabel: "Closed enquiries",
                rows: function () {
                  return leads.filter(function (l) { return l.status === "won" || l.status === "lost"; })
                    .sort(byNewest).map(leadRow);
                },
                footer: { label: "All contacts", run: function () { show("contacts"); } },
              },
              {
                l: "Follow-ups due", n: outstanding, note: outstanding ? "today or overdue" : "all clear",
                tone: outstanding ? "warn" : "ok",
                caption: outstanding
                  ? outstanding + " " + plural(outstanding, "follow-up is", "follow-ups are") + " due today or already past."
                  : "Nothing due today and nothing overdue.",
                empty: "Nothing due. Anything you schedule will appear here on the day it's due.",
                rows: function () {
                  return allFollowUps(leads)
                    .filter(function (f) { return !f.fu.done && fuBucket(f) !== "upcoming"; })
                    .map(function (item) {
                      return {
                        title: item.lead.name,
                        sub: item.fu.note + " · due " + crmDate(item.fu.due),
                        pill: fuBucket(item) === "overdue" ? "Overdue" : "Today",
                        pillTone: fuBucket(item) === "overdue" ? "overdue" : "today",
                        action: {
                          label: "Mark done",
                          run: function () {
                            return HL.post("/api/leads/" + item.lead.id + "/followups/" + item.fu.id,
                              { done: true }, "PATCH").then(reload);
                          },
                        },
                        open: function () { openProfile(item.lead, reload); },
                      };
                    });
                },
                footer: { label: "All follow-ups", run: function () { show("followups"); } },
              },
            ];

            var kpi = HL.el("div", "soc-kpi crm-kpi");
            METRICS.forEach(function (k) {
              // A button, not a div: this is a control, so it should be
              // reachable by keyboard and announce itself as one.
              var c = HL.el("button", "skpi " + k.tone);
              c.type = "button";
              c.setAttribute("aria-label", k.l + ": " + k.n + ". Show the records behind this.");
              var lab = HL.el("span", "skpi-l");
              lab.appendChild(HL.el("i", "skpi-dot"));
              lab.appendChild(HL.el("span", null, k.l));
              c.appendChild(lab);
              c.appendChild(HL.el("b", null, String(k.n)));
              c.appendChild(HL.el("span", "skpi-n", k.note));
              c.addEventListener("click", function () {
                openMetric({
                  label: k.l, value: k.n, tone: k.tone, caption: k.caption,
                  empty: k.empty, rows: k.rows, sectionLabel: k.sectionLabel, footer: k.footer,
                });
              });
              kpi.appendChild(c);
            });
            v.appendChild(kpi);

            // Pipeline value, only from deal values actually recorded.
            var valued = open.filter(function (l) { return l.value != null; });
            var pv = valued.reduce(function (a, l) { return a + l.value; }, 0);
            /* This was a full-width panel whose entire content, on a new
               account, was "no deal values recorded yet" — a box explaining
               an absence, directly under six boxes of numbers. It is a line
               of fine print now. It still says the same true thing; it just
               doesn't take the second-most prominent slot on the page to
               say it. */
            var pvLine = HL.el("p", "crm-fine");
            pvLine.textContent = valued.length
              ? money(pv) + " in open opportunities, from the " + valued.length
                + " of " + open.length + " enquiries that have a value on them"
                + (wonValue ? ". " + money(wonValue) + " won so far." : ".")
              : "Put a value on an enquiry when you quote it and the pipeline total appears here.";
            v.appendChild(pvLine);

            // recommendations from real records
            var rec = HL.el("section", "soc-sec");
            rec.appendChild(HL.el("h3", "soc-h", "Needs attention"));
            var rl = HL.el("div", "soc-list");
            var items = [];
            var over = allFollowUps(leads).filter(function (f) { return fuBucket(f) === "overdue"; });
            if (over.length) items.push({ tone: "bad", t: over.length + " follow-up" + (over.length > 1 ? "s are" : " is") + " overdue.", tab: "followups",
              who: over.map(function (f) { return f.lead || f; }) });
            var untouched = leads.filter(function (l) {
              return l.status === "new" && !(l.followUps || []).length;
            });
            if (untouched.length) items.push({ tone: "warn", t: untouched.length + " new enquir" + (untouched.length > 1 ? "ies have" : "y has") + " no follow-up scheduled.", tab: "pipeline", who: untouched });
            var stale = leads.filter(function (l) {
              if (["proposal", "negotiation"].indexOf(l.status) < 0) return false;
              var h = (l.history || []).filter(function (x) { return x.to === l.status; }).pop();
              var since = h ? new Date(h.at) : new Date(l.createdAt);
              return Date.now() - since.getTime() > 7 * 86400e3;
            });
            if (stale.length) items.push({ tone: "warn", t: stale.length + " enquir" + (stale.length > 1 ? "ies have" : "y has") + " sat in Proposal or Negotiation over a week.", tab: "pipeline", who: stale });
            // With no leads at all, "every enquiry has a next step" is true
            // but reads as though there are some. Say the plain thing.
            if (!items.length) {
              items.push(leads.length
                ? { tone: "ok", t: "Nothing overdue and every new enquiry has a next step.", tab: "pipeline" }
                : { tone: "dim", t: "No enquiries yet. When one arrives it'll show up here.", tab: "contacts" });
            }
            items.forEach(function (i) {
              var row = HL.el("div", "soc-rec " + i.tone);
              row.appendChild(HL.el("span", "soc-rec-dot"));
              var t = HL.el("span", "soc-rec-t");
              t.appendChild(HL.el("b", null, i.t));
              /* Name the people. "24 new enquiries have no follow-up" tells
                 you a number; "Mia Fletcher, Tom Whitlock and 22 others"
                 tells you whose morning it is. The list is already in hand —
                 it is what produced the count. */
              if (i.who && i.who.length) {
                var names = i.who.slice(0, 2).map(function (l) { return l.name; }).filter(Boolean);
                var rest = i.who.length - names.length;
                if (names.length) {
                  t.appendChild(HL.el("span", null,
                    names.join(", ") + (rest > 0 ? " and " + rest + " other" + (rest > 1 ? "s" : "") : "")));
                }
              }
              row.appendChild(t);
              // Straight to the one person when there is only one of them.
              var only = i.who && i.who.length === 1 ? i.who[0] : null;
              var b = HL.el("button", "btn ghost sm", only ? "Open " + (only.name || "") : "Open");
              b.type = "button";
              b.addEventListener("click", function () {
                if (only) openProfile(only, reload); else show(i.tab);
              });
              row.appendChild(b);
              rl.appendChild(row);
            });
            rec.appendChild(rl);
            v.appendChild(rec);

            /* An "AI insights" heading whose only content was "this isn't
               wired up yet" has been removed. Two of the five blocks on this
               page were about things that don't exist, and they were the
               first thing a new customer read. The absence is still honest
               where it belongs — inside a lead's profile, where the summary
               would actually appear — rather than as a section heading on
               the page you open every morning. */

            /* ---- and the thing that was missing: people ----
               The overview showed six numbers, two apologies and not one
               customer. These are the real records, newest first, and
               clicking one opens the same profile the contacts table does. */
            if (leads.length) {
              var recent = leads.slice().sort(function (a, b) {
                return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
              }).slice(0, 6);

              var lat = HL.el("section", "soc-sec");
              var lh = HL.el("div", "crm-lat-h");
              lh.appendChild(HL.el("h3", "soc-h", "Latest enquiries"));
              var allBtn = HL.el("button", "btn ghost sm", "See all " + leads.length + " \u2192");
              allBtn.type = "button";
              allBtn.addEventListener("click", function () { show("contacts"); });
              lh.appendChild(allBtn);
              lat.appendChild(lh);

              var list = HL.el("div", "crm-lat");
              recent.forEach(function (l) {
                var row = HL.el("button", "crm-lat-row");
                row.type = "button";
                var ini = (l.name || "?").trim().charAt(0).toUpperCase();
                row.appendChild(HL.el("span", "crm-lat-av", ini));
                var mid = HL.el("span", "crm-lat-m");
                mid.appendChild(HL.el("b", null, l.name || "Unnamed enquiry"));
                var sub = [l.note, l.email, l.phone].filter(Boolean)[0] || "No details yet";
                mid.appendChild(HL.el("span", null, sub));
                row.appendChild(mid);
                var st = HL.el("span", "crm-lat-st");
                st.textContent = STAGE_LABEL[l.status] || HL.stageLabel(l.status || "new");
                row.appendChild(st);
                row.appendChild(HL.el("span", "crm-lat-when", timeAgo(l.createdAt)));
                row.addEventListener("click", function () { openProfile(l, reload); });
                list.appendChild(row);
              });
              lat.appendChild(list);
              v.appendChild(lat);
            }

            return v;
          }

          /* ---- contacts table ---- */
          function viewContacts() {
            var v = HL.el("div", "soc-pane");
            var bar = HL.el("div", "crm-bar");
            var q = HL.el("input", "input");
            q.placeholder = "Search name, email, phone, company…";
            bar.appendChild(q);
            var stageF = HL.select([{ value: "", label: "All stages" }].concat(LEAD_STAGES.map(function (s) {
              return { value: s, label: STAGE_LABEL[s] };
            })), "");
            stageF.className = "select";
            bar.appendChild(stageF);
            var add = HL.el("button", "btn sm", "Add contact");
            add.addEventListener("click", function () { newLeadModal(leads, reload); });
            bar.appendChild(add);
            v.appendChild(bar);

            var tableWrap = HL.el("div", "crm-tw");
            v.appendChild(tableWrap);

            function rows() {
              var term = q.value.trim().toLowerCase();
              var list = leads.filter(function (l) {
                if (stageF.value && l.status !== stageF.value) return false;
                if (!term) return true;
                return [l.name, l.email, l.phone, l.company, l.interest].filter(Boolean)
                  .join(" ").toLowerCase().indexOf(term) >= 0;
              });
              tableWrap.innerHTML = "";
              if (!list.length) {
                var n = HL.el("div", "empty-note");
                n.appendChild(HL.el("b", null, leads.length ? "Nothing matches that" : "No contacts yet"));
                n.appendChild(HL.el("p", null, leads.length
                  ? "Try a different search or clear the stage filter."
                  : "Enquiries from your website land here automatically. You can also add one by hand."));
                tableWrap.appendChild(n);
                return;
              }
              var t = HL.el("table", "crm-table");
              var th = HL.el("tr");
              ["Contact", "Company", "Email", "Phone", "Source", "Stage", "Added"].forEach(function (h) {
                th.appendChild(HL.el("th", null, h));
              });
              t.appendChild(th);
              list.forEach(function (l) {
                var tr = HL.el("tr");
                var c1 = HL.el("td");
                var who = HL.el("div", "crm-who");
                who.appendChild(HL.el("span", "crm-av", initials(l.name)));
                who.appendChild(HL.el("b", null, l.name));
                c1.appendChild(who);
                tr.appendChild(c1);
                tr.appendChild(HL.el("td", null, l.company || "—"));
                tr.appendChild(HL.el("td", null, l.email || "—"));
                tr.appendChild(HL.el("td", null, l.phone || "—"));
                tr.appendChild(HL.el("td", null, l.source || "manual"));
                var st = HL.el("td");
                st.appendChild(HL.el("span", "pill-st " + l.status, STAGE_LABEL[l.status] || l.status));
                tr.appendChild(st);
                tr.appendChild(HL.el("td", null, crmDate(l.createdAt)));
                tr.addEventListener("click", function () { openProfile(l, reload); });
                t.appendChild(tr);
              });
              tableWrap.appendChild(t);
            }
            q.addEventListener("input", rows);
            stageF.addEventListener("change", rows);
            rows();
            return v;
          }

          /* ---- companies grouped view ---- */
          function viewCompanies() {
            var v = HL.el("div", "soc-pane");
            var bar = HL.el("div", "crm-bar");
            var q = HL.el("input", "input");
            q.placeholder = "Search company…";
            bar.appendChild(q);
            v.appendChild(bar);

            var tableWrap = HL.el("div", "crm-tw");
            v.appendChild(tableWrap);

            function rows() {
              var term = q.value.trim().toLowerCase();
              var companies = {};
              leads.forEach(function (l) {
                var named = String(l.company || "").trim();
                var co = named || "No company";
                if (!companies[co]) {
                  companies[co] = { name: co, unnamed: !named, leads: [], open: 0, won: 0, value: 0, lost: 0, valued: 0 };
                }
                companies[co].leads.push(l);
                if (OPEN_STAGES.indexOf(l.status) >= 0) companies[co].open += 1;
                if (l.status === "won") companies[co].won += 1;
                if (l.status === "lost") companies[co].lost += 1;
                // Count how many leads actually carried a value, so the Value
                // column can tell "nobody priced this" from "priced at nil".
                if (l.value != null) { companies[co].value += l.value; companies[co].valued += 1; }
              });
              var list = Object.keys(companies).filter(function (name) {
                return !term || name.toLowerCase().indexOf(term) >= 0;
              }).sort();
              tableWrap.innerHTML = "";
              if (!list.length) {
                var n = HL.el("div", "empty-note");
                n.appendChild(HL.el("b", null, leads.length ? "Nothing matches that" : "No companies yet"));
                n.appendChild(HL.el("p", null, leads.length
                  ? "Try a different search."
                  : "Companies appear here as leads are added."));
                tableWrap.appendChild(n);
                return;
              }
              var t = HL.el("table", "crm-table");
              var th = HL.el("tr");
              ["Company", "Leads", "Open", "Won", "Value", "Conversion"].forEach(function (h) {
                th.appendChild(HL.el("th", null, h));
              });
              t.appendChild(th);

              // A count of nothing is dimmed rather than bolded — "0 won" and
              // "2 won" are different news and shouldn't carry the same weight.
              function numCell(n, tone) {
                var td = HL.el("td");
                td.appendChild(HL.el("span", "crm-num" + (n ? " " + tone : " zero"), String(n)));
                return td;
              }

              list.forEach(function (name) {
                var c = companies[name];
                var tr = HL.el("tr");

                var c1 = HL.el("td");
                var who = HL.el("div", "crm-co-name");
                // The catch-all bucket isn't a company, so it doesn't get a
                // monogram — "NC" would read as a firm called that.
                who.appendChild(HL.el("span", "crm-co-ini" + (c.unnamed ? " none" : ""),
                  c.unnamed ? "—" : initials(name)));
                who.appendChild(HL.el("b", null, name));
                c1.appendChild(who);
                tr.appendChild(c1);

                // Leads is a count, not a verdict — it stays neutral so the
                // two columns that do carry one are the ones you notice.
                tr.appendChild(numCell(c.leads.length, "plain"));
                tr.appendChild(numCell(c.open, "open"));
                tr.appendChild(numCell(c.won, "won"));
                // money(0) is "A$0", which reads as a recorded zero. No lead
                // here carried a value at all, so say nothing rather than nil.
                tr.appendChild(HL.el("td", null, c.valued ? money(c.value) : "—"));
                var closed = c.won + c.lost;
                tr.appendChild(HL.el("td", null, closed ? Math.round((c.won / closed) * 100) + "%" : "—"));
                t.appendChild(tr);
              });
              tableWrap.appendChild(t);
            }
            q.addEventListener("input", rows);
            rows();
            return v;
          }

          /* ---- pipeline kanban with drag and drop ---- */
          function viewPipeline() {
            var v = HL.el("div", "soc-pane");
            var open = leads.filter(function (l) { return OPEN_STAGES.indexOf(l.status) >= 0; });
            var valued = open.filter(function (l) { return l.value != null; });
            var sum = HL.el("div", "crm-sum");
            [
              ["Opportunities", open.length],
              ["Valued", valued.length + " of " + open.length],
              ["Open value", valued.length ? money(valued.reduce(function (a, l) { return a + l.value; }, 0)) : "—"],
              ["Average", valued.length ? money(valued.reduce(function (a, l) { return a + l.value; }, 0) / valued.length) : "—"],
            ].forEach(function (s) {
              var c = HL.el("div", "crm-sc");
              c.appendChild(HL.el("b", null, String(s[1])));
              c.appendChild(HL.el("span", null, s[0]));
              sum.appendChild(c);
            });
            v.appendChild(sum);

            var board = HL.el("div", "kan");
            LEAD_STAGES.forEach(function (stage) {
              var col = HL.el("div", "kan-col");
              col.dataset.stage = stage;
              var h = HL.el("div", "kan-h");
              h.appendChild(HL.el("b", null, STAGE_LABEL[stage]));
              var mine = leads.filter(function (l) { return l.status === stage; });
              h.appendChild(HL.el("span", null, String(mine.length)));
              col.appendChild(h);
              var body = HL.el("div", "kan-b");
              mine.forEach(function (l) {
                var card = HL.el("div", "kan-card");
                card.draggable = true;
                card.dataset.id = l.id;
                card.appendChild(HL.el("b", null, l.name));
                if (l.company) card.appendChild(HL.el("span", "kc-co", l.company));
                if (l.interest) card.appendChild(HL.el("span", "kc-i", l.interest.slice(0, 90)));
                var foot = HL.el("div", "kc-f");
                if (l.value != null) foot.appendChild(HL.el("span", "kc-v", money(l.value)));
                foot.appendChild(HL.el("span", "kc-s", l.source || "manual"));
                card.appendChild(foot);
                var nextFu = (l.followUps || []).filter(function (f) { return !f.done; })
                  .sort(function (a, b) { return new Date(a.due) - new Date(b.due); })[0];
                if (nextFu) {
                  var fu = HL.el("span", "kc-fu" + (new Date(nextFu.due) < new Date() ? " over" : ""),
                    "Follow up " + crmDate(nextFu.due));
                  card.appendChild(fu);
                }
                card.addEventListener("click", function () { openProfile(l, reload); });
                card.addEventListener("dragstart", function (e) {
                  e.dataTransfer.setData("text/plain", l.id);
                  card.classList.add("dragging");
                });
                card.addEventListener("dragend", function () { card.classList.remove("dragging"); });
                body.appendChild(card);
              });
              if (!mine.length) body.appendChild(HL.el("p", "kan-empty", "—"));
              col.appendChild(body);

              col.addEventListener("dragover", function (e) { e.preventDefault(); col.classList.add("over"); });
              col.addEventListener("dragleave", function () { col.classList.remove("over"); });
              col.addEventListener("drop", function (e) {
                e.preventDefault();
                col.classList.remove("over");
                var id = e.dataTransfer.getData("text/plain");
                var l = leads.filter(function (x) { return x.id === id; })[0];
                if (!l || l.status === stage) return;
                HL.post("/api/leads/" + id, { status: stage }, "PATCH").then(function () {
                  HL.toast(l.name + " → " + STAGE_LABEL[stage]);
                  reload();
                }).catch(function (err) { HL.toast(err.message, true); });
              });
              board.appendChild(col);
            });
            v.appendChild(board);
            v.appendChild(HL.el("p", "fine", "Drag a card to move it. Every move is saved and recorded on the contact's timeline."));
            return v;
          }

          /* ---- follow-ups ---- */
          function viewFollowups() {
            var v = HL.el("div", "soc-pane");
            var all = allFollowUps(leads);
            var groups = [
              ["overdue", "Overdue"], ["today", "Due today"], ["upcoming", "Upcoming"], ["done", "Completed"],
            ];
            var any = false;
            groups.forEach(function (g) {
              var mine = all.filter(function (f) { return fuBucket(f) === g[0]; });
              if (!mine.length) return;
              any = true;
              var sec = HL.el("section", "soc-sec");
              sec.appendChild(HL.el("h3", "soc-h", g[1] + " · " + mine.length));
              var list = HL.el("div", "soc-list");
              mine.slice(0, 40).forEach(function (item) {
                var row = HL.el("div", "crm-fu " + g[0]);
                var tick = HL.el("button", "cp-fu-tick", item.fu.done ? "✓" : "");
                tick.addEventListener("click", function (e) {
                  e.stopPropagation();
                  HL.post("/api/leads/" + item.lead.id + "/followups/" + item.fu.id, { done: !item.fu.done }, "PATCH")
                    .then(reload);
                });
                row.appendChild(tick);
                var b = HL.el("div", "soc-rb");
                b.appendChild(HL.el("span", "soc-cap", item.fu.note));
                b.appendChild(HL.el("span", "soc-when", item.lead.name + " · " + crmDate(item.fu.due)));
                row.appendChild(b);
                row.appendChild(HL.el("span", "crm-pri " + (item.fu.priority || "medium"), item.fu.priority || "medium"));
                var op = HL.el("button", "btn ghost sm", "Open");
                op.addEventListener("click", function () { openProfile(item.lead, reload); });
                row.appendChild(op);
                list.appendChild(row);
              });
              sec.appendChild(list);
              v.appendChild(sec);
            });
            if (!any) {
              var n = HL.el("div", "empty-note");
              n.appendChild(HL.el("b", null, "No follow-ups yet"));
              n.appendChild(HL.el("p", null, "Open a contact and set one. Businesses lose customers to forgotten " +
                "follow-ups more than anything else."));
              v.appendChild(n);
            }
            return v;
          }

          /* ---- activity ---- */
          function viewActivity() {
            var v = HL.el("div", "soc-pane");
            var rows = (log || []).filter(function (a) {
              return ["lead", "appointment", "message", "calendar"].indexOf(a.type) >= 0;
            }).slice(0, 40);
            if (!rows.length) {
              var n = HL.el("div", "empty-note");
              n.appendChild(HL.el("b", null, "Nothing recorded yet"));
              n.appendChild(HL.el("p", null, "Customer activity shows up here as enquiries arrive and move through " +
                "your pipeline."));
              v.appendChild(n);
              return v;
            }
            var list = HL.el("div", "act-list");
            rows.forEach(function (a) {
              var row = HL.el("div", "act");
              row.appendChild(HL.el("span", "act-dot " + (a.type || "")));
              var b = HL.el("div", "act-body");
              b.appendChild(HL.el("span", "act-msg", a.message));
              b.appendChild(HL.el("span", "act-when", crmDate(a.at)));
              row.appendChild(b);
              list.appendChild(row);
            });
            v.appendChild(list);
            return v;
          }

          CRM_TABS.forEach(function (t) {
            var b = HL.el("button", "soc-tab", t.label);
            b.type = "button";
            b.dataset.tab = t.id;
            b.addEventListener("click", function () { show(t.id); });
            nav.appendChild(b);
          });
          paint(current);
          return root;
        });
    },
  };

  /* ================= APPOINTMENTS =================
     The checkpoint page: a month calendar, and an upcoming list grouped by
     day. Every number is counted from a stored appointment — nothing here is
     projected.

     The organising idea is that a day is a thing you can open. Clicking a
     date, an event in a cell, "+2 more", a stat tile or a row in the list all
     land in the same place: that day's sheet, with its bookings and the
     actions you'd want on them. One destination, many doors.

     Actions re-fetch and repaint in place rather than reloading the route, so
     the sheet you're working in stays open and stays correct. */
  HL.pages.appointments = {
    title: function () { return HL.word("appointments", "Appointments"); },
    render: function () {
      return Promise.all([
        HL.api("/api/appointments"),
        HL.api("/api/knowledge"),
        HL.api("/api/profile"),
      ]).then(function (res) {
        var appts = res[0] || [], kb = res[1] || {}, profile = res[2] || {};
        var root = HL.el("div", "appt");
        var TZ = profile.timezone || "";

        var MONTHS = ["January", "February", "March", "April", "May", "June",
                      "July", "August", "September", "October", "November", "December"];
        var DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

        /* ---------- derived state, recomputed after every change ---------- */
        var now, today0, tomorrow0, week0, live, upcoming, earlier, todayCount, weekCount;

        function dayStart(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
        function sameDay(a, b) { return dayStart(a).getTime() === dayStart(b).getTime(); }

        function recompute() {
          now = new Date();
          today0 = dayStart(now);
          tomorrow0 = new Date(today0); tomorrow0.setDate(tomorrow0.getDate() + 1);
          week0 = new Date(today0); week0.setDate(week0.getDate() + 7);

          live = appts.filter(function (a) { return a.status !== "cancelled"; });
          upcoming = live
            .filter(function (a) { return a.status !== "completed" && new Date(a.startsAt) >= now; })
            .sort(function (a, b) { return new Date(a.startsAt) - new Date(b.startsAt); });
          earlier = appts
            .filter(function (a) { return upcoming.indexOf(a) < 0; })
            .sort(function (a, b) { return new Date(b.startsAt) - new Date(a.startsAt); });
          todayCount = live.filter(function (a) {
            var d = new Date(a.startsAt);
            return d >= today0 && d < tomorrow0;
          }).length;
          weekCount = upcoming.filter(function (a) { return new Date(a.startsAt) < week0; }).length;
        }
        recompute();

        function onDay(date) {
          return live.filter(function (a) { return sameDay(new Date(a.startsAt), date); })
            .sort(function (a, b) { return new Date(a.startsAt) - new Date(b.startsAt); });
        }

        /* ---------- small formatters ---------- */
        function pad(n) { return String(n).padStart(2, "0"); }
        function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
        function hm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
        function dur(m) {
          m = m || 60;
          if (m < 60) return m + " min";
          var h = Math.floor(m / 60), r = m % 60;
          return r ? h + "h " + r + "m" : h + (h === 1 ? " hour" : " hours");
        }
        function dayTitle(d) {
          if (sameDay(d, today0)) return "Today";
          if (sameDay(d, tomorrow0)) return "Tomorrow";
          return DOW[d.getDay()];
        }
        function longDay(d) {
          return DOW[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
        }

        /* ---------- repaint after a change, without leaving the page ------- */
        function refresh() {
          return HL.api("/api/appointments").then(function (fresh) {
            appts = fresh || [];
            recompute();
            paintStats();
            paintNote();
            renderCal();
            paintList();
          });
        }

        // Run a write, then repaint. `reopen` is the day to put back on screen
        // so acting from inside a day sheet doesn't throw you out of it.
        function act(promise, message, reopen) {
          return promise
            .then(function () { return refresh(); })
            .then(function () {
              if (message) HL.toast(message);
              if (reopen) dayModal(reopen);
              else HL.closeModal();
            });
        }

        /* ---------- book / edit ----------
           Date and time are native pickers rather than a text box the server
           has to guess at. The natural-language parser still exists for the
           phone and chat paths; it just isn't the only way in any more. */
        function bookModal(appt, presetDate) {
          var base = appt ? new Date(appt.startsAt)
                   : presetDate ? (function () {
                       var d = new Date(presetDate);
                       d.setHours(10, 0, 0, 0);
                       return d;
                     })()
                   : (function () { var d = new Date(now.getTime() + 36e5); d.setMinutes(0, 0, 0); return d; })();

          var name = HL.input("Full name", appt ? appt.customer_name : "");
          var phone = HL.input("Optional", appt ? appt.phone : "");
          var service = HL.input("What's it for?", appt ? appt.service : "");
          var dateI = HL.input("", ymd(base)); dateI.type = "date";
          var timeI = HL.input("", hm(base)); timeI.type = "time";
          var durI = HL.select([
            { value: 15, label: "15 min" }, { value: 30, label: "30 min" },
            { value: 45, label: "45 min" }, { value: 60, label: "1 hour" },
            { value: 90, label: "1.5 hours" }, { value: 120, label: "2 hours" },
            { value: 180, label: "3 hours" }, { value: 240, label: "4 hours" },
          ], appt ? (appt.durationMinutes || 60) : 60);

          var body = HL.el("div", "appt-form");
          var r1 = HL.el("div", "frow");
          r1.appendChild(HL.field("Customer", name));
          r1.appendChild(HL.field("Phone", phone));
          body.appendChild(r1);
          body.appendChild(HL.field("Service", service));
          var r2 = HL.el("div", "frow");
          r2.appendChild(HL.field("Date", dateI));
          r2.appendChild(HL.field("Time", timeI));
          r2.appendChild(HL.field("Length", durI));
          body.appendChild(r2);

          if (!appt) {
            var chips = HL.el("div", "appt-chips");
            [["Today", 0, 10], ["Tomorrow 10am", 1, 10], ["Tomorrow 2pm", 1, 14], ["Next week", 7, 10]]
              .forEach(function (c) {
                var b = HL.el("button", null, c[0]);
                b.type = "button";
                b.addEventListener("click", function () {
                  var d = new Date(today0); d.setDate(d.getDate() + c[1]);
                  dateI.value = ymd(d);
                  timeI.value = pad(c[2]) + ":00";
                });
                chips.appendChild(b);
              });
            body.appendChild(chips);
          }

          if (TZ) body.appendChild(HL.el("p", "appt-tz", "Saved in " + TZ + "."));

          HL.modal(appt ? "Edit booking" : "New booking", body, function () {
            if (!name.value.trim()) { HL.toast("Who's it for?", true); name.focus(); return true; }
            if (!service.value.trim()) { HL.toast("What's it for?", true); service.focus(); return true; }
            if (!dateI.value || !timeI.value) { HL.toast("Pick a date and time", true); return true; }

            var payload = {
              customer_name: name.value.trim(),
              phone: phone.value.trim(),
              service: service.value.trim(),
              when: dateI.value + "T" + timeI.value,
              durationMinutes: parseInt(durI.value, 10),
            };
            var day = new Date(dateI.value + "T00:00:00");
            return (appt
              ? HL.post("/api/appointments/" + appt.id, payload, "PATCH")
              : HL.post("/api/appointments", payload)
            ).then(function () {
              return act(Promise.resolve(), appt ? "Saved" : "Booked", day).then(function () { return true; });
            });
          }, appt ? "Save" : "Book it");
        }

        /* ---------- a day, opened ---------- */
        function dayModal(date) {
          var d = new Date(date);
          var list = onDay(d);
          var mins = list.reduce(function (n, a) { return n + (a.durationMinutes || 60); }, 0);

          var body = HL.el("div", "appt-dm");
          var sub = HL.el("p", "appt-dm-sub");
          sub.textContent = list.length
            ? list.length + (list.length === 1 ? " booking · " : " bookings · ") + dur(mins) + " booked"
            : "Nothing booked.";
          body.appendChild(sub);

          if (!list.length) {
            var none = HL.el("div", "appt-dm-none");
            none.appendChild(HL.el("p", null, "This day is completely free."));
            body.appendChild(none);
          }

          list.forEach(function (a) {
            var past = new Date(a.startsAt) < now;
            var row = HL.el("div", "appt-dm-row" + (a.status !== "booked" ? " off" : ""));

            var rail = HL.el("div", "appt-dm-rail");
            rail.appendChild(HL.el("div", "t", HL.fmtTime(a.startsAt)));
            rail.appendChild(HL.el("div", "d", dur(a.durationMinutes)));
            row.appendChild(rail);

            var main = HL.el("div", "appt-dm-main");
            var head = HL.el("div", "appt-dm-head");
            head.appendChild(HL.el("span", "n", a.customer_name));
            if (a.status !== "booked") {
              head.appendChild(HL.el("span", "pill-st " + a.status, a.status));
            } else if (a.createdBy === "harper") {
              head.appendChild(HL.el("span", "appt-by", "by Harper"));
            }
            main.appendChild(head);
            if (a.service) main.appendChild(HL.el("div", "s", a.service));
            if (a.phone) main.appendChild(HL.el("div", "p", a.phone));

            if (a.status === "booked") {
              var acts = HL.el("div", "appt-dm-acts");
              var edit = HL.el("button", "btn ghost sm", "Edit");
              edit.addEventListener("click", function () { bookModal(a, null); });
              acts.appendChild(edit);

              if (past) {
                var done = HL.el("button", "btn ghost sm", "Mark done");
                done.addEventListener("click", function () {
                  act(HL.post("/api/appointments/" + a.id, { status: "completed" }, "PATCH"), "Marked done", d);
                });
                acts.appendChild(done);
              }

              var cx = HL.el("button", "btn danger sm", "Cancel");
              cx.addEventListener("click", function () {
                act(HL.post("/api/appointments/" + a.id, { status: "cancelled" }, "PATCH"), "Cancelled", d);
              });
              acts.appendChild(cx);
              main.appendChild(acts);
            }
            row.appendChild(main);
            body.appendChild(row);
          });

          HL.modal(longDay(d), body, function () {
            bookModal(null, d);
            return true;   // the booking form replaces this sheet in place
          }, "Book this day");
        }

        /* ---------- toolbar ---------- */
        var bar = HL.el("div", "appt-bar");
        bar.appendChild(HL.el("p", null,
          "Harper books into this calendar and checks for clashes first." +
          (TZ ? " All times are " + TZ + "." : "")));
        var add = HL.el("button", "btn", "New booking");
        add.addEventListener("click", function () { bookModal(null, null); });
        bar.appendChild(add);
        root.appendChild(bar);

        /* ---------- counts, each one a door into the thing it counts ------- */
        var statsWrap = HL.el("div");
        root.appendChild(statsWrap);

        /* Dec 12, minimal: the next 7 days as one strip. Each day shows how
           many bookings it has; tap a day to open it. Replaces three big
           number boxes that said much the same thing. */
        function paintStats() {
          statsWrap.innerHTML = "";
          if (!appts.length) return;
          var strip = HL.el("div", "appt-week");
          for (var i = 0; i < 7; i++) {
            (function (d) {
              var n = onDay(d).filter(function (a) { return a.status !== "cancelled"; }).length;
              var b = HL.el("button", "appt-wd" + (i === 0 ? " today" : "") + (n ? " has" : ""));
              b.type = "button";
              b.appendChild(HL.el("span", "w", i === 0 ? "Today" : DOW[d.getDay()].slice(0, 3)));
              b.appendChild(HL.el("b", null, String(d.getDate())));
              var dots = HL.el("span", "dots");
              for (var k = 0; k < Math.min(n, 4); k++) dots.appendChild(HL.el("i"));
              b.appendChild(dots);
              b.title = n ? n + (n === 1 ? " booking" : " bookings") : "Nothing booked";
              b.addEventListener("click", function () { dayModal(d); });
              strip.appendChild(b);
            })(new Date(today0.getTime() + i * 864e5));
          }
          statsWrap.appendChild(strip);
          statsWrap.appendChild(HL.el("p", "appt-sum", todayCount + (todayCount === 1 ? " booking" : " bookings") + " today \u00b7 " + weekCount + " this week \u00b7 " + upcoming.length + " coming up"));
          return;
          var grid = HL.el("div", "appt-stats");
          [
            { n: todayCount, l: todayCount === 1 ? "booking today" : "bookings today",
              go: function () { dayModal(today0); } },
            { n: weekCount, l: "in the next 7 days",
              go: upcoming.length ? function () { dayModal(new Date(upcoming[0].startsAt)); } : null },
            { n: upcoming.length, l: "upcoming in total", go: null },
          ].forEach(function (s) {
            var c = HL.el(s.go ? "button" : "div", "appt-stat" + (s.n ? " on" : "") + (s.go ? " tap" : ""));
            if (s.go) { c.type = "button"; c.addEventListener("click", s.go); }
            c.appendChild(HL.el("div", "n", String(s.n)));
            c.appendChild(HL.el("div", "l", s.l));
            grid.appendChild(c);
          });
          statsWrap.appendChild(grid);
        }
        paintStats();

        /* ---------- what isn't built yet, said once ---------- */
        var noteWrap = HL.el("div");
        root.appendChild(noteWrap);

        function paintNote() {
          noteWrap.innerHTML = "";
          var missing = [];
          if (!(kb.services && kb.services.length)) missing.push("services");
          if (!(kb.staff && kb.staff.length)) missing.push("staff");
          if (!(kb.hours && Object.keys(kb.hours).length)) missing.push("opening hours");
          if (!missing.length) return;
          var note = HL.el("div", "appt-note");
          var txt = HL.el("span");
          txt.textContent = "Add your " + missing.join(", ").replace(/, ([^,]*)$/, " and $1") + " so Harper only books when you're free.";
          note.appendChild(txt);
          var link = HL.el("a", null, "Set them up");
          link.href = "#/settings?s=knowledge";
          note.appendChild(link);
          noteWrap.appendChild(note);
        }
        paintNote();

        /* ---------- month calendar ---------- */
        var cursor = new Date(); cursor.setDate(1);
        var cal = HL.panel("Calendar", null);
        var nav = HL.el("div", "appt-cal-nav");
        var monthLabel = HL.el("div", "m");
        var prev = HL.el("button", null, "‹"); prev.type = "button"; prev.title = "Previous month";
        var today = HL.el("button", "wide", "Today"); today.type = "button";
        var next = HL.el("button", null, "›"); next.type = "button"; next.title = "Next month";
        nav.appendChild(monthLabel); nav.appendChild(prev); nav.appendChild(today); nav.appendChild(next);
        cal.querySelector(".panel-head").appendChild(nav);
        var calBody = HL.el("div", "panel-body");
        cal.appendChild(calBody);
        /* The calendar is appended AFTER the lists further down. On an
           account with seven bookings it is 638px of mostly empty grid —
           7 of 32 cells had anything in them — and it was sitting between
           you and the only part of this page you read daily. A month view
           is for planning; a list is for Tuesday morning. The list goes
           first and the calendar keeps its place underneath. */

        function renderCal() {
          monthLabel.textContent = MONTHS[cursor.getMonth()] + " " + cursor.getFullYear();
          calBody.innerHTML = "";
          var grid = HL.el("div", "bigcal-grid");
          ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach(function (w) {
            grid.appendChild(HL.el("div", "bigcal-dow", w));
          });

          var y = cursor.getFullYear(), m = cursor.getMonth();
          var lead = (new Date(y, m, 1).getDay() + 6) % 7;   // Monday-first
          var days = new Date(y, m + 1, 0).getDate();
          for (var i = 0; i < lead; i++) grid.appendChild(HL.el("div", "bigcal-day dim"));

          for (var dd = 1; dd <= days; dd++) {
            (function (dnum) {
              var date = new Date(y, m, dnum);
              var dow = (date.getDay() + 6) % 7;
              var cell = HL.el("div", "bigcal-day tap" + (dow > 4 ? " wknd" : ""));
              if (sameDay(date, now)) cell.classList.add("today");

              var mine = onDay(date);
              if (mine.length) cell.classList.add("has");

              // The whole cell is the target — a date with nothing on it is
              // still the fastest way to book into that date.
              cell.setAttribute("role", "button");
              cell.tabIndex = 0;
              cell.setAttribute("aria-label", longDay(date) + " — " +
                (mine.length ? mine.length + (mine.length === 1 ? " booking" : " bookings") : "nothing booked"));
              function open() { dayModal(date); }
              cell.addEventListener("click", open);
              cell.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
              });

              cell.appendChild(HL.el("div", "dnum", String(dnum)));
              mine.slice(0, 2).forEach(function (a) {
                var ev = HL.el("div", "bigcal-ev" + (a.status === "completed" ? " done" : ""));
                ev.innerHTML = '<i class="ev-dot"></i><span>' +
                  HL.esc(HL.fmtTime(a.startsAt)) + " " + HL.esc(a.customer_name) + "</span>";
                ev.title = a.customer_name + (a.service ? " — " + a.service : "");
                cell.appendChild(ev);
              });
              // On a phone a cell is ~36px wide and no event label fits, so the
              // events give way to a single count. The day is tappable either
              // way, so nothing becomes unreachable. CSS picks which shows.
              if (mine.length) cell.appendChild(HL.el("div", "bigcal-count", String(mine.length)));
              if (mine.length > 2) {
                var more = HL.el("div", "bigcal-more");
                more.appendChild(document.createTextNode("+" + (mine.length - 2)));
                // the word is dropped on narrow screens, where a cell is ~36px
                more.appendChild(HL.el("span", "more-word", " more"));
                cell.appendChild(more);
              }
              grid.appendChild(cell);
            })(dd);
          }
          calBody.appendChild(grid);
        }
        prev.addEventListener("click", function () { cursor.setMonth(cursor.getMonth() - 1); renderCal(); });
        next.addEventListener("click", function () { cursor.setMonth(cursor.getMonth() + 1); renderCal(); });
        today.addEventListener("click", function () {
          cursor = new Date(); cursor.setDate(1); renderCal();
        });
        renderCal();

        /* ---------- upcoming, grouped by day ---------- */
        var listWrap = HL.el("div", "appt-lists");
        root.appendChild(listWrap);
        root.appendChild(cal);          // calendar under the list, not over it

        function row(a, past) {
          var r = HL.el("div", "appt-row tap" + (past ? " off" : ""));
          r.setAttribute("role", "button");
          r.tabIndex = 0;
          var open = function () { dayModal(new Date(a.startsAt)); };
          r.addEventListener("click", open);
          r.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
          });

          if (past) r.appendChild(HL.el("div", "appt-date", HL.fmtDay(a.startsAt)));
          r.appendChild(HL.el("div", "appt-time", HL.fmtTime(a.startsAt)));

          var who = HL.el("div", "appt-who");
          var nameLine = HL.el("div", "n");
          nameLine.appendChild(document.createTextNode(a.customer_name));
          if (a.createdBy === "harper" && !past) nameLine.appendChild(HL.el("span", "appt-by", "Harper"));
          who.appendChild(nameLine);
          who.appendChild(HL.el("div", "s",
            [a.service, dur(a.durationMinutes)].filter(Boolean).join(" · ")));
          r.appendChild(who);

          if (a.status === "booked") {
            r.appendChild(HL.el("span", "appt-chev", "›"));
          } else {
            r.appendChild(HL.el("span", "pill-st " + a.status, a.status));
          }
          return r;
        }

        function paintList() {
          listWrap.innerHTML = "";

          var up = HL.panel("Upcoming", null);
          var upBody = HL.el("div", "panel-body");

          if (!appts.length) {
            upBody.appendChild(HL.blank({
              icon: HL.ICON_CAL,
              title: "Nothing booked yet",
              body: "Harper can take bookings over the phone and put them straight on this page. " +
                    "You can also click any day in the calendar below to book into it.",
              action: "Make the first booking",
              onAction: function () { bookModal(null, null); },
            }));
          } else if (!upcoming.length) {
            upBody.appendChild(HL.el("p", "sec-intro", "Nothing coming up. Click a date above to book one in."));
          } else {
            var groups = [], index = {};
            upcoming.forEach(function (a) {
              var key = dayStart(new Date(a.startsAt)).getTime();
              if (index[key] === undefined) { index[key] = groups.length; groups.push({ key: key, items: [] }); }
              groups[index[key]].items.push(a);
            });
            groups.forEach(function (g) {
              var d = new Date(g.key);
              var day = HL.el("div", "appt-day");
              var label = HL.el("button", "appt-dlabel");
              label.type = "button";
              label.addEventListener("click", function () { dayModal(d); });
              label.appendChild(HL.el("b", null, dayTitle(d)));
              label.appendChild(HL.el("span", null,
                d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3)));
              day.appendChild(label);
              var rows = HL.el("div", "appt-rows");
              g.items.forEach(function (a) { rows.appendChild(row(a, false)); });
              day.appendChild(rows);
              upBody.appendChild(day);
            });
          }
          up.appendChild(upBody);
          listWrap.appendChild(up);

          if (earlier.length) {
            var past = HL.panel("Earlier", null);
            var pastBody = HL.el("div", "panel-body");
            var rows2 = HL.el("div", "appt-rows");
            earlier.slice(0, 8).forEach(function (a) { rows2.appendChild(row(a, true)); });
            pastBody.appendChild(rows2);
            past.appendChild(pastBody);
            listWrap.appendChild(past);
          }
        }
        paintList();

        return root;
      });
    },
  };

  /* ================= WEBSITE MANAGER ================= */
  HL.pages.website = {
    title: "Website",
    render: function () {
      return Promise.all([HL.api("/api/website"), HL.api("/api/profile")]).then(function (res) {
        var site = res[0], profile = res[1];
        var root = HL.el("div", "wsite");
        var isBuilt = site.mode === "built" && (site.hasDraft || site.published);
        var isExternal = site.mode === "external" && site.externalUrl;

        /* ================= header: what this is, and its state ================= */
        var head = HL.el("div", "whead");
        var hl = HL.el("div", "whead-l");
        hl.appendChild(HL.el("h2", "whead-title", isBuilt ? (site.title || "Your website") : isExternal ? "Your website" : "Your website"));
        var statusText = isBuilt
          ? (site.hasDraft ? "Draft — not live yet" : "Live · published " + HL.fmtWhen(site.publishedAt))
          : isExternal ? "Linked — hosted elsewhere"
          : "Not set up yet";
        var chip = HL.el("span", "wchip " + (isBuilt ? (site.hasDraft ? "draft" : "live") : isExternal ? "ext" : "none"), statusText);
        hl.appendChild(chip);
        if (isBuilt && site.hasDraft && site.published) {
          hl.appendChild(HL.el("span", "wchip live", "Previous version still live"));
        }
        head.appendChild(hl);

        /* (the size switch lives in the preview bar below — one switch, not two) */
        var viewport;
        root.appendChild(head);

        /* ================= the preview stage ================= */
        var stage = HL.el("div", "wstage");
        var bar = HL.el("div", "wbar");
        var dots = HL.el("div", "wdots");
        dots.innerHTML = "<i></i><i></i><i></i>";
        bar.appendChild(dots);
        var addr = HL.el("div", "waddr");
        bar.appendChild(addr);
        /* The dev-desktop / dev-tablet / dev-phone frames already existed in
           the stylesheet — bezels, widths, a notch — but nothing ever changed
           the class, so the viewport was hardcoded to desktop and the other
           two were unreachable. This is the switch they were waiting for. */
        var DEVICES = [
          ["desktop", "Desktop", '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M9 21h6M12 17v4"/></svg>'],
          ["tablet",  "iPad",    '<svg viewBox="0 0 24 24"><rect x="5" y="2.5" width="14" height="19" rx="2.2"/><path d="M11 18.6h2"/></svg>'],
          ["phone",   "iPhone",  '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M11 18.6h2"/></svg>']
        ];
        var devWrap = HL.el("div", "wdev");
        devWrap.setAttribute("role", "group");
        devWrap.setAttribute("aria-label", "Preview size");
        var devBtns = {};
        function setDevice(id) {
          // only swap the device class — the viewport carries others (is-empty)
          viewport.classList.remove("dev-desktop", "dev-tablet", "dev-phone");
          viewport.classList.add("wview", "dev-" + id);
          Object.keys(devBtns).forEach(function (k) {
            var on = k === id;
            devBtns[k].classList.toggle("on", on);
            devBtns[k].setAttribute("aria-pressed", on ? "true" : "false");
          });
        }
        DEVICES.forEach(function (d) {
          var b = HL.el("button", "wdev-b");
          b.type = "button";
          b.title = d[1] + " view";
          b.setAttribute("aria-label", d[1] + " view");
          b.innerHTML = d[2];
          b.addEventListener("click", function () { setDevice(d[0]); });
          devBtns[d[0]] = b;
          devWrap.appendChild(b);
        });
        bar.appendChild(devWrap);

        var barActions = HL.el("div", "wbar-act");
        bar.appendChild(barActions);
        stage.appendChild(bar);

        viewport = HL.el("div", "wview dev-desktop");
        setDevice("desktop");
        stage.appendChild(viewport);

        var frame = null;
        function shimmer() {
          viewport.classList.remove("refreshing");
          void viewport.offsetWidth;          // restart the animation
          viewport.classList.add("refreshing");
          setTimeout(function () { viewport.classList.remove("refreshing"); }, 950);
        }
        function reloadFrame() {
          if (!frame) return;
          shimmer();
          frame.src = (isBuilt ? site.publicPath : site.externalUrl) + (isBuilt ? "?t=" + Date.now() : "");
        }

        function iconBtn(label, svg, fn) {
          var b = HL.el("button", "wact");
          b.type = "button";
          b.title = label;
          b.setAttribute("aria-label", label);
          b.innerHTML = svg;
          b.addEventListener("click", fn);
          return b;
        }
        var IC_REFRESH = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/></svg>';
        var IC_OPEN = '<svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14L21 3"/></svg>';

        if (isBuilt) {
          var previewSrc = site.hasDraft ? "/api/website/draft" : site.publicPath;
          addr.textContent = site.hasDraft ? "draft preview — only you can see this" : location.origin + site.publicPath;
          frame = document.createElement("iframe");
          frame.className = "wframe";
          frame.src = previewSrc + "?t=" + Date.now();
          frame.title = site.hasDraft ? "Draft preview of your website" : "Live preview of your website";
          viewport.appendChild(frame);
          shimmer();
          barActions.appendChild(iconBtn("Refresh preview", IC_REFRESH, function () {
            shimmer(); frame.src = previewSrc + "?t=" + Date.now();
          }));
          if (site.published && site.publicPath) {
            var openA = HL.el("a", "wact");
            openA.href = site.publicPath; openA.target = "_blank"; openA.rel = "noopener";
            openA.title = "Open the live page"; openA.innerHTML = IC_OPEN;
            barActions.appendChild(openA);
          }
        } else if (isExternal) {
          addr.textContent = site.externalUrl;
          // Ask the server whether the site allows framing BEFORE burning a
          // viewport on it. A blocked iframe renders as silent white — the
          // browser won't tell us — so guessing meant most customers' first
          // sight of this page was a void with an apology under it.
          var holder = HL.el("div", "wholder");
          viewport.appendChild(holder);
          HL.api("/api/website/embeddable").then(function (emb) {
            if (emb.embeddable) {
              frame = document.createElement("iframe");
              frame.className = "wframe";
              frame.src = site.externalUrl;
              frame.title = "Preview of your website";
              holder.appendChild(frame);
            } else {
              var card = HL.el("div", "wsite-card");
              var dom = String(site.externalUrl).replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
              card.innerHTML =
                '<div class="wsc-globe"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg></div>' +
                '<h3>' + HL.esc(dom) + "</h3>" +
                "<p>Your site is linked and your AI team reads it — it just doesn't allow being shown inside other pages. That's a privacy setting on their side, and it's common.</p>";
              var go = HL.el("a", "btn sm", "Open " + dom + " ↗");
              go.href = site.externalUrl; go.target = "_blank"; go.rel = "noopener";
              card.appendChild(go);
              holder.appendChild(card);
            }
          }).catch(function () {
            var f2 = document.createElement("iframe");
            f2.className = "wframe"; f2.src = site.externalUrl; f2.title = "Preview of your website";
            holder.appendChild(f2);
          });
          var openB = HL.el("a", "wact");
          openB.href = site.externalUrl; openB.target = "_blank"; openB.rel = "noopener";
          openB.title = "Open in a new tab"; openB.innerHTML = IC_OPEN;
          barActions.appendChild(openB);
        } else {
          addr.textContent = "No website yet";
          /* This used to be a centred icon and a paragraph in the middle of
             a 580px-tall empty stage — the biggest thing on the page was
             the nothing. The stage is a preview, so it previews: the four
             sections the AI writes, in order, at page scale. The sentence
             listing them was doing that job in prose, which is a worse way
             to show a layout. */
          var empty = HL.el("div", "wempty");
          var mock = HL.el("div", "we-mock");
          mock.setAttribute("aria-hidden", "true");
          [["hero", "Hero"], ["", "What you do"], ["", "Why people choose you"],
           ["", "How to reach you"]].forEach(function (s) {
            var sec = HL.el("div", "wm-sec " + s[0]);
            sec.appendChild(HL.el("span", "wm-tag", s[1]));
            sec.appendChild(HL.el("span", "wm-l a"));
            sec.appendChild(HL.el("span", "wm-l b"));
            mock.appendChild(sec);
          });
          empty.appendChild(mock);

          var say = HL.el("div", "we-say");
          say.appendChild(HL.el("h3", null, "Let's build you a website"));
          say.appendChild(HL.el("p", null,
            "Your AI team writes all four sections using what it already knows about " +
            (profile && profile.name ? profile.name : "your business") + ". About a minute."));
          var mk = HL.el("button", "btn", "Build it now");
          mk.addEventListener("click", function () { openStudio("Build me a website for my business"); });
          say.appendChild(mk);
          /* The question everyone has before pressing a button labelled
             "build my website" is whether it goes out in public. */
          say.appendChild(HL.el("span", "we-fine", "Nothing goes live until you press publish."));
          empty.appendChild(say);
          /* The stage is min(62vh,580px) because that's a sensible size for
             a website preview. There's no website to preview here, so it
             sizes to its contents instead of holding 200px of empty grey
             open under the pitch. */
          viewport.classList.add("is-empty");
          viewport.appendChild(empty);
        }
        root.appendChild(stage);

        /* ================= scan & publish ================= */
        if (isBuilt) {
          var pubRow = HL.el("div", "wpub");
          var scanBtn = HL.el("button", "btn ghost", "Security scan");
          var pubBtn = HL.el("button", "btn", site.hasDraft ? "Publish to the web" : "Published ✓");
          if (!site.hasDraft) pubBtn.disabled = true;

          // one compact line: sweep animation while scanning, then the verdict
          var line = HL.el("div", "wscan-line");
          var details = HL.el("div", "wscan-details");
          var lastReport = null;

          var SCAN_WORDS = ["Checking scripts…", "Checking links…", "Checking embedded content…", "Checking forms…", "Checking SEO & accessibility…"];
          function animateScan(fetcher, after) {
            line.className = "wscan-line running";
            details.classList.remove("on");
            line.innerHTML = '<span class="wsl-bar"></span><span class="wsl-text">' + SCAN_WORDS[0] + "</span>";
            var wi = 0;
            var cycler = setInterval(function () {
              wi = (wi + 1) % SCAN_WORDS.length;
              var t = line.querySelector(".wsl-text");
              if (t) t.textContent = SCAN_WORDS[wi];
            }, 420);
            var t0 = Date.now();
            fetcher().then(function (rep) {
              // let the sweep play at least ~1.5s so the scan reads as a scan
              setTimeout(function () {
                clearInterval(cycler);
                showLine(rep);
                if (after) after(rep, null);
              }, Math.max(0, 1500 - (Date.now() - t0)));
            }).catch(function (e) {
              clearInterval(cycler);
              line.className = "wscan-line bad";
              line.textContent = e.message;
              if (after) after(null, e);
            });
          }

          function showLine(rep) {
            lastReport = rep;
            var fails = rep.checks.filter(function (c) { return !c.ok; });
            line.className = "wscan-line " + (rep.publishable ? (rep.qualFails ? "warn" : "ok") : "bad");
            var msg = rep.publishable
              ? (rep.qualFails
                ? "✓ " + rep.score + "% — safe to publish · " + rep.qualFails + " quality tip" + (rep.qualFails > 1 ? "s" : "")
                : "✓ " + rep.score + "% — perfect, every check passed")
              : "✗ " + rep.secFails + " security issue" + (rep.secFails > 1 ? "s" : "") + " block publishing";
            line.innerHTML = '<span class="wsl-text">' + HL.esc(msg) + "</span>" +
              '<span class="wsl-free">scans are free</span>';
            if (fails.length) {
              var fix = HL.el("button", "btn sm wsl-fix", "Fix with AI");
              fix.addEventListener("click", function () {
                askAI("The security scan found these problems — fix every one of them in the website draft: " +
                  fails.map(function (c) { return c.label + " (" + (c.detail || "fix this") + ")"; }).join("; "));
              });
              line.appendChild(fix);
              var tog = HL.el("button", "wsl-more", "details");
              tog.addEventListener("click", function () { details.classList.toggle("on"); });
              line.appendChild(tog);
              details.innerHTML = "";
              fails.forEach(function (c) {
                var r = HL.el("div", "wscan-row fail");
                r.innerHTML = '<span class="wsc-bad">✗</span><span>' + HL.esc(c.label) + " <em>" + HL.esc(c.detail) + "</em></span>";
                details.appendChild(r);
              });
            }
          }

          scanBtn.addEventListener("click", function () {
            scanBtn.disabled = true;
            animateScan(function () { return HL.api("/api/website/scan"); }, function () { scanBtn.disabled = false; });
          });

          pubBtn.addEventListener("click", function () {
            pubBtn.disabled = true; pubBtn.textContent = "Scanning & publishing…";
            var job = HL.jobStart ? HL.jobStart("website", "Publishing your website") : null;
            animateScan(function () {
              return HL.post("/api/website/publish", {}).then(function (out) { return out.report; });
            }, function (rep, err) {
              if (err) {
                if (job) HL.jobDone(job, "Publish blocked — fix the security issues", false);
                pubBtn.disabled = false; pubBtn.textContent = "Publish to the web";
                HL.api("/api/website/scan").then(showLine).catch(function () {});
                return;
              }
              if (job) HL.jobDone(job, "Website published — it's live", true);
              stage.classList.add("landed");
              setTimeout(function () { HL.navigate(); }, 1500);
            });
          });

          pubRow.appendChild(scanBtn);
          pubRow.appendChild(pubBtn);
          root.appendChild(pubRow);
          root.appendChild(line);
          root.appendChild(details);
        }

        /* ================= ask-for-a-change bar ================= */
        var askWrap = HL.el("div", "wask");
        var thinkRow = HL.el("div", "wask-think");
        askWrap.appendChild(thinkRow);

        var askForm = HL.el("form", "wask-form");
        var askInput = HL.input(isBuilt
          ? "Tell your AI team what to change…"
          : "Describe the site you want…");
        askInput.className = "input wask-input";
        var askBtn = HL.el("button", "btn", isBuilt ? "Make the change" : "Build it");
        askBtn.type = "submit";
        askForm.appendChild(askInput);
        askForm.appendChild(askBtn);
        askWrap.appendChild(askForm);

        /* Suggestions only when there's a site to change. The three on the
           empty state were "Build me a website", "Build a one-page site with
           my services" and "Make me a landing page for bookings" — three
           wordings of the button already sitting above them, so the page
           offered one action four times. Once a site exists the suggestions
           are four genuinely different edits, which is when a suggestion
           earns its place. */
        if (isBuilt) {
          var chips = HL.el("div", "wchips");
          ["Make the hero darker", "Add our opening hours", "Add a contact section", "Make it feel more premium"]
          .forEach(function (t) {
            var c = HL.el("button", "wchip-s", t);
            c.type = "button";
            c.addEventListener("click", function () { askAI(t); });
            chips.appendChild(c);
          });
          askWrap.appendChild(chips);
        }
        root.appendChild(askWrap);

        var busy = false;
        root._keepAlive = function () { return !!studio || busy; };
        function askAI(text) {
          if (busy || !text.trim()) return;
          busy = true;
          askBtn.disabled = true;
          askInput.value = "";
          thinkRow.innerHTML = "";
          thinkRow.classList.add("on");
          var head2 = HL.el("div", "wt-head");
          head2.innerHTML = '<span class="wt-dots"><i></i><i></i><i></i></span><span class="wt-label">Thinking…</span>';
          thinkRow.appendChild(head2);
          var steps = HL.el("div", "wt-steps");
          thinkRow.appendChild(steps);

          var waiting = {}, done = 0, settled = false;
          var job = HL.jobStart ? HL.jobStart("website", text.slice(0, 42)) : null;
          function label(t) { return (HL.STEP_LABELS && HL.STEP_LABELS[t]) || t.replace(/_/g, " "); }
          function finish(msg, ok) {
            settled = true;
            head2.querySelector(".wt-dots").remove();
            head2.querySelector(".wt-label").textContent = done ? "Did " + done + " step" + (done > 1 ? "s" : "") : "Done";
            var m = HL.el("div", "wt-reply" + (ok ? "" : " bad"), msg);
            thinkRow.appendChild(m);
            busy = false;
            askBtn.disabled = false;
            if (job) HL.jobDone(job, ok ? (done ? "Website updated — " + text.slice(0, 36) : "Answered") : "Couldn't finish: " + text.slice(0, 30), ok);
            if (ok && done) {
              stage.classList.add("landed");
              reloadFrame();
              var nowPage = (location.hash || "").replace(/^#\//, "").split("?")[0];
              if (nowPage === "website") setTimeout(function () { HL.navigate(); }, 1800);
            }
          }

          // the AI gets told where the request came from, so a bare "add our
          // hours" is understood as a change to this site, not a new topic
          var framed = "[Request from the Website page" +
            (isBuilt ? " — a HarperLinks-built site already exists; read it and edit it" : "") +
            "] " + text;
          HL.stream("/api/chat/stream", { thread: "web", message: framed, employee: "web" }, function (ev) {
            if (ev.phase === "model") head2.querySelector(".wt-label").textContent = "Thinking…";
            else if (ev.phase === "tool-start") {
              head2.querySelector(".wt-label").textContent = "Working…";
              if (job) HL.jobStep(job, label(ev.tool) + "…");
              var r = HL.el("div", "wt-step pending");
              r.innerHTML = '<span class="wt-spin"></span><span>' + HL.esc(label(ev.tool)) + "</span>";
              steps.appendChild(r);
              (waiting[ev.tool] = waiting[ev.tool] || []).push(r);
            } else if (ev.phase === "step") {
              var row = (waiting[ev.tool] || []).shift();
              if (!row) { row = HL.el("div", "wt-step"); steps.appendChild(row); }
              row.className = "wt-step";
              row.innerHTML = (ev.ok ? '<span class="wt-ok">✓</span>' : '<span class="wt-bad">!</span>') +
                "<span>" + HL.esc(label(ev.tool)) + "</span>";
              done++;
            } else if (ev.phase === "done") finish(ev.reply || "Done.", true);
            else if (ev.phase === "error") finish(ev.error, false);
          }).then(function () {
            if (!settled) finish("The connection dropped mid-change — nothing was lost, try again.", false);
          }).catch(function (e) {
            if (!settled) finish(e.message || "Couldn't reach your AI team.", false);
          });
        }
        askForm.addEventListener("submit", function (e) { e.preventDefault(); openStudio(askInput.value); });

        /* ================= the studio =================
           Typing a request turns the page into a two-pane builder: the
           conversation on the left, the live preview on the right. A fresh
           build starts with a few tap-to-answer questions so the first draft
           is close; edits go straight to work. */
        var studio = null;
        var SUGGEST = [
          "Build me a website for my business",
          "Build me a one-page site that gets bookings",
          "Make the hero section darker and bolder",
          "Make it feel more premium",
          "Make the headline shorter and punchier",
          "Add our opening hours",
          "Add a contact form at the bottom",
          "Add a section with customer reviews",
          "Add a photo gallery of our work",
          "Add a services section with prices",
          "Add a big booking button at the top",
          "Use dark colours with gold accents",
          "Use light colours and lots of white space",
          "Use my brand colours",
          "Change the font to something more modern",
          "Then I want you to add a booking section",
          "Then I want you to make it mobile friendly",
          "Then I want you to add our reviews",
          "Then I want you to publish it",
          "Rewrite the text so it sounds friendlier",
          "Rewrite the text so it sounds more professional"
        ];
        function ghostFor(val) {
          if (!val || val.length < 2 || /\n/.test(val)) return "";
          var low = val.toLowerCase(), best = "";
          // match the tail of what's typed (last 1-6 words) against a phrase start
          var words = low.split(/(\s+)/);
          for (var k = Math.min(words.length, 11); k >= 1; k--) {
            var tail = words.slice(words.length - k).join("");
            if (tail.trim().length < 2) continue;
            for (var i = 0; i < SUGGEST.length; i++) {
              var sg = SUGGEST[i], sl = sg.toLowerCase();
              if (sl.indexOf(tail.replace(/^\s+/, "")) === 0 && sl.length > tail.trim().length) {
                best = sg.slice(tail.replace(/^\s+/, "").length);
                return best;
              }
            }
          }
          return best;
        }

        function openStudio(text) {
          text = String(text || "").trim();
          if (!text) return;
          if (!studio) buildStudio();
          studio.send(text);
        }

        function buildStudio() {
          var home = stage.parentNode, next = stage.nextSibling;
          var wrap = HL.el("div", "wst");
          var chat = HL.el("aside", "wst-chat");
          var top = HL.el("div", "wst-top");
          var back = HL.el("button", "wst-back");
          back.type = "button";
          back.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>';
          back.title = "Back to the Website page";
          back.setAttribute("aria-label", "Back to the Website page");
          top.appendChild(back);
          top.appendChild(HL.el("div", "wst-title", isBuilt ? "Editing your website" : "Building your website"));
          chat.appendChild(top);
          var msgs = HL.el("div", "wst-msgs");
          chat.appendChild(msgs);

          var comp = HL.el("form", "wst-comp");
          var field = HL.el("div", "wst-field");
          var ghost = HL.el("div", "wst-ghost");
          var ta = document.createElement("textarea");
          ta.rows = 1;
          ta.placeholder = "Ask for a change…";
          ta.setAttribute("aria-label", "Message your AI team");
          field.appendChild(ghost); field.appendChild(ta);
          var hint = HL.el("span", "wst-hint", "Tab");
          field.appendChild(hint);
          var go = HL.el("button", "wst-send");
          go.type = "submit";
          go.setAttribute("aria-label", "Send");
          go.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
          comp.appendChild(field); comp.appendChild(go);
          chat.appendChild(comp);

          var right = HL.el("div", "wst-prev");
          wrap.appendChild(chat); wrap.appendChild(right);
          root.insertBefore(wrap, root.firstChild);
          right.appendChild(stage);
          root.classList.add("studio-on");
          document.body.classList.add("wst-open");
          requestAnimationFrame(function () { wrap.classList.add("in"); });

          function paintGhost() {
            var g = ghostFor(ta.value);
            ghost.innerHTML = "";
            ghost.appendChild(document.createTextNode(ta.value));
            if (g && ta.selectionStart === ta.value.length) {
              var sp = HL.el("span", null, g); ghost.appendChild(sp);
              field.classList.add("has-ghost");
            } else field.classList.remove("has-ghost");
            ta.style.height = "auto";
            ta.style.height = Math.min(140, ta.scrollHeight) + "px";
          }
          ta.addEventListener("input", paintGhost);
          ta.addEventListener("keyup", paintGhost);
          ta.addEventListener("keydown", function (e) {
            var g = ghostFor(ta.value);
            if (g && (e.key === "Tab" || (e.key === "ArrowRight" && ta.selectionStart === ta.value.length))) {
              e.preventDefault(); ta.value += g; paintGhost(); return;
            }
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); comp.requestSubmit(); }
          });
          comp.addEventListener("submit", function (e) {
            e.preventDefault();
            var v = ta.value.trim();
            if (!v || busyS) return;
            ta.value = ""; paintGhost();
            send(v);
          });

          function close() {
            if (busyS) return;
            wrap.classList.remove("in"); wrap.classList.add("out");
            setTimeout(function () {
              if (next && next.parentNode === home) home.insertBefore(stage, next); else home.appendChild(stage);
              wrap.remove(); root.classList.remove("studio-on"); document.body.classList.remove("wst-open");
              studio = null;
              if (builtSomething) HL.navigate();
            }, 260);
          }
          back.addEventListener("click", close);

          function scroll() { msgs.scrollTop = msgs.scrollHeight; }
          function bubble(who, html) {
            var b = HL.el("div", "wst-msg " + who);
            if (html != null) b.innerHTML = html;
            msgs.appendChild(b); scroll(); return b;
          }
          function typeInto(el, text, cb) {
            var n = 0, step = Math.max(2, Math.round(text.length / 140));
            (function tick() {
              n = Math.min(text.length, n + step);
              el.innerHTML = HL.md(text.slice(0, n));
              scroll();
              if (n < text.length) setTimeout(tick, 16); else if (cb) cb();
            })();
          }

          var busyS = false, asked = false, builtSomething = false, built = isBuilt;

          /* one question at a time, tap to answer */
          function askQuestions(prompt, done) {
            var wait = bubble("ai", '<div class="wst-wait"><i></i><i></i><i></i><span>Getting a few details…</span></div>');
            HL.post("/api/website/questions", { prompt: prompt }).catch(function () { return { questions: [] }; }).then(function (out) {
              wait.remove();
              var qs = (out && out.questions) || [];
              if (!qs.length) return done([]);
              bubble("ai", HL.md("Before I start — a few quick taps so the first draft is right."));
              var answers = [], i = 0;
              var card = HL.el("div", "wst-q");
              msgs.appendChild(card);
              function showQ() {
                var q = qs[i];
                card.classList.remove("swap"); void card.offsetWidth; card.classList.add("swap");
                card.innerHTML = "";
                var hd = HL.el("div", "wst-q-hd");
                hd.appendChild(HL.el("span", "wst-q-n", (i + 1) + " of " + qs.length));
                var skip = HL.el("button", "wst-q-skip", "Skip");
                skip.type = "button";
                hd.appendChild(skip);
                card.appendChild(hd);
                card.appendChild(HL.el("div", "wst-q-t", q.q));
                if (q.multi) card.appendChild(HL.el("div", "wst-q-sub", "Pick any"));
                var list = HL.el("div", "wst-q-opts");
                var picked = [];
                q.options.forEach(function (o, k) {
                  var b = HL.el("button", "wst-opt");
                  b.type = "button";
                  b.innerHTML = '<span class="wst-opt-k">' + (k + 1) + "</span><span>" + HL.esc(o) + "</span>";
                  b.addEventListener("click", function () {
                    if (q.multi) {
                      var at = picked.indexOf(o);
                      if (at >= 0) picked.splice(at, 1); else picked.push(o);
                      b.classList.toggle("on", at < 0);
                      okBtn.disabled = !picked.length;
                    } else answer(o);
                  });
                  list.appendChild(b);
                });
                card.appendChild(list);
                var other = HL.el("form", "wst-q-other");
                var oi = HL.input("Something else…");
                other.appendChild(oi);
                var okBtn = HL.el("button", "wst-q-ok", q.multi ? "Done" : "Use this");
                okBtn.type = "submit";
                if (q.multi) okBtn.disabled = true;
                other.appendChild(okBtn);
                card.appendChild(other);
                oi.addEventListener("input", function () { if (q.multi) okBtn.disabled = !picked.length && !oi.value.trim(); });
                other.addEventListener("submit", function (e) {
                  e.preventDefault();
                  var extra = oi.value.trim();
                  if (q.multi) answer(picked.concat(extra ? [extra] : []).join(", "));
                  else if (extra) answer(extra);
                });
                skip.addEventListener("click", function () { answer(null); });
                scroll();
              }
              function answer(a) {
                if (a) answers.push({ q: qs[i].q, a: a });
                i++;
                if (i < qs.length) showQ();
                else {
                  card.remove();
                  if (answers.length) bubble("me", answers.map(function (x) {
                    return '<span class="wst-ans"><b>' + HL.esc(x.q.replace(/\?$/, "")) + "</b>" + HL.esc(x.a) + "</span>";
                  }).join(""));
                  done(answers);
                }
              }
              showQ();
            });
          }

          function run(prompt) {
            busyS = true; go.disabled = true;
            var b = bubble("ai");
            var head = HL.el("div", "wt-head");
            head.innerHTML = '<span class="wt-dots"><i></i><i></i><i></i></span><span class="wt-label">Thinking…</span>';
            b.appendChild(head);
            var steps = HL.el("div", "wt-steps"); b.appendChild(steps);
            var body = HL.el("div", "wst-body"); b.appendChild(body);
            var waiting = {}, done = 0, settled = false, wrote = false;
            var job = HL.jobStart ? HL.jobStart("website", prompt.slice(0, 42)) : null;
            function label(t) { return (HL.STEP_LABELS && HL.STEP_LABELS[t]) || t.replace(/_/g, " "); }
            viewport.classList.add("building");
            function finish(msg, ok) {
              if (settled) return; settled = true;
              var d = head.querySelector(".wt-dots"); if (d) d.remove();
              head.querySelector(".wt-label").textContent = done ? "Did " + done + " step" + (done > 1 ? "s" : "") : (ok ? "Done" : "Stopped");
              viewport.classList.remove("building");
              if (job) HL.jobDone(job, ok ? (done ? "Website updated" : "Answered") : "Couldn't finish", ok);
              typeInto(body, msg, function () { busyS = false; go.disabled = false; ta.focus(); });
              if (!ok) b.classList.add("bad");
              if (ok && wrote) { builtSomething = true; built = true; showDraft(); }
            }
            var framed = "[Request from the Website page" +
              (built ? " — a HarperLinks-built site already exists; read it and edit it" : "") + "] " + prompt;
            HL.stream("/api/chat/stream", { thread: "web", message: framed, employee: "web" }, function (ev) {
              if (ev.phase === "tool-start") {
                head.querySelector(".wt-label").textContent = "Working…";
                if (job) HL.jobStep(job, label(ev.tool) + "…");
                var r = HL.el("div", "wt-step pending");
                r.innerHTML = '<span class="wt-spin"></span><span>' + HL.esc(label(ev.tool)) + "</span>";
                steps.appendChild(r); scroll();
                (waiting[ev.tool] = waiting[ev.tool] || []).push(r);
              } else if (ev.phase === "step") {
                var row = (waiting[ev.tool] || []).shift();
                if (!row) { row = HL.el("div", "wt-step"); steps.appendChild(row); }
                row.className = "wt-step";
                row.innerHTML = (ev.ok ? '<span class="wt-ok">✓</span>' : '<span class="wt-bad">!</span>') +
                  "<span>" + HL.esc(label(ev.tool)) + "</span>";
                done++;
                if (ev.ok && /^(build|edit)_website$/.test(ev.tool)) { wrote = true; showDraft(); }
              } else if (ev.phase === "done") finish(ev.reply || "Done.", true);
              else if (ev.phase === "error") finish(ev.error, false);
            }).then(function () {
              if (!settled) finish("The connection dropped mid-change — nothing was lost, try again.", false);
            }).catch(function (e) {
              if (!settled) finish(e.message || "Couldn't reach your AI team.", false);
            });
          }

          // swap whatever the preview shows for the latest draft
          function showDraft() {
            viewport.classList.remove("is-empty");
            viewport.innerHTML = "";
            var fr = document.createElement("iframe");
            fr.className = "wframe";
            fr.title = "Preview of your website";
            fr.src = "/api/website/draft?t=" + Date.now();
            viewport.appendChild(fr);
            viewport.classList.remove("refreshing"); void viewport.offsetWidth; viewport.classList.add("refreshing");
            if (typeof addr !== "undefined" && addr) addr.textContent = "Draft preview — not live yet";
          }

          function send(text) {
            bubble("me", HL.esc(text).replace(/\n/g, "<br>"));
            if (!built && !asked) {
              asked = true; busyS = true; go.disabled = true;
              askQuestions(text, function (answers) {
                busyS = false; go.disabled = false;
                var full = text + (answers.length ? "\n\nThe owner's answers:\n" + answers.map(function (x) { return "- " + x.q + " " + x.a; }).join("\n") : "");
                run(full);
              });
            } else run(text);
          }

          setTimeout(function () { ta.focus(); }, 300);
          studio = { send: send, close: close };
        }


        /* ================= lower tools ================= */
        var tools = HL.el("div", "wtools");

        /* version history */
        if (isBuilt && site.versions && site.versions.length) {
          var hist = HL.panel("Earlier versions", "Every change is reversible");
          var hb = HL.el("div", "panel-body");
          site.versions.slice().reverse().forEach(function (v, i) {
            var realIndex = site.versions.length - 1 - i;
            var vr = HL.el("div", "wver");
            var vl = HL.el("div", "wver-l");
            vl.appendChild(HL.el("div", "wver-note", v.note || "earlier version"));
            vl.appendChild(HL.el("div", "wver-at", HL.fmtWhen(v.at)));
            vr.appendChild(vl);
            var rb = HL.el("button", "btn ghost sm", "Restore");
            rb.addEventListener("click", function () {
              rb.disabled = true; rb.textContent = "Restoring…";
              HL.post("/api/website/restore", { index: realIndex })
                .then(function () { HL.toast("Restored"); HL.navigate(); })
                .catch(function (err) { HL.toast(err.message, true); rb.disabled = false; rb.textContent = "Restore"; });
            });
            vr.appendChild(rb);
            hb.appendChild(vr);
          });
          hist.appendChild(hb);
          tools.appendChild(hist);
        }

        /* ---- the site's address ----
           Every built site has a free one of ours the moment the wildcard
           DNS exists, and can wear the customer's own domain: they point a
           CNAME at us, we check it from our side and say plainly whether
           it's arrived — no "wait 24-48 hours and hope". */
        if (isBuilt) {
          var domCard = HL.panel("Your address", "Where people find this site");
          var db = HL.el("div", "panel-body");
          HL.api("/api/website/domain").then(function (d) {
            var ours = HL.el("div", "dom-row");
            ours.innerHTML = "<span class='dom-label'>Included</span><code>" + HL.esc(d.ours) + "</code>";
            var cp = HL.el("button", "conn-btn ghost", "Copy");
            cp.addEventListener("click", function () {
              navigator.clipboard.writeText("https://" + d.ours).then(function () { HL.toast("Copied"); });
            });
            ours.appendChild(cp);
            db.appendChild(ours);

            var mine = HL.el("div", "dom-own");
            var inp = HL.input("yourbusiness.com.au", d.domain || "");
            var go = HL.el("button", "btn sm", d.domain ? "Update" : "Connect my domain");
            var status = HL.el("p", "dom-status");
            function check() {
              status.textContent = "Checking your DNS…";
              HL.api("/api/website/domain/check").then(function (c) {
                if (c.state === "pointed") { status.textContent = "✓ " + c.domain + " is pointed at us — live."; status.className = "dom-status ok"; }
                else if (c.state === "wrong-target") { status.textContent = c.domain + " exists but points at " + (c.found || "somewhere else") + ". Change the CNAME to " + c.target + "."; status.className = "dom-status warn"; }
                else if (c.state === "no-dns") { status.textContent = "Not seeing DNS for " + c.domain + " yet. Add a CNAME record pointing to " + c.target + " — it can take a little while to appear."; status.className = "dom-status"; }
                else status.textContent = "";
              }).catch(function () { status.textContent = ""; });
            }
            go.addEventListener("click", function () {
              var v = inp.value.trim();
              if (!v) return HL.toast("Type your domain first.", true);
              go.disabled = true;
              HL.post("/api/website/domain", { domain: v }).then(function (o) {
                HL.toast(o.domain + " connected");
                go.disabled = false; go.textContent = "Update";
                check();
              }).catch(function (e) { HL.toast(e.message, true); go.disabled = false; });
            });
            var row = HL.el("div", "ingest-row");
            row.appendChild(inp); row.appendChild(go);
            mine.appendChild(HL.el("div", "dom-label", "Or your own domain"));
            mine.appendChild(row);
            mine.appendChild(status);
            db.appendChild(mine);
            if (d.domain) check();
          }).catch(function () {});
          domCard.appendChild(db);
          tools.appendChild(domCard);
        }

        /* link an existing site */
        var linkCard = HL.panel(isExternal ? "Linked website" : "Already have a website?", "We'll preview it here and learn your voice from it");
        var lb = HL.el("div", "panel-body");
        var lrow = HL.el("div", "ingest-row");
        var lurl = HL.input(site.externalUrl || "https://yourbusiness.com");
        var lgo = HL.el("button", "ingest-btn", "Link & learn");
        lgo.addEventListener("click", function () {
          var v = lurl.value.trim();
          if (!v) return HL.toast("Paste a website address first.", true);
          lgo.disabled = true; lgo.textContent = "Learning…";
          // /api/ingest answers immediately with {started:true} and does the
          // reading in the background — this used to read out.profile.name
          // off that reply and throw "Cannot read properties of undefined".
          // Now we watch the real scan instead.
          HL.post("/api/website/link", { url: v })
            .then(function () { return HL.post("/api/ingest", { url: v }); })
            .then(function () { return HL.scanWatch(v); })
            .then(function (scan) {
              HL.toast(scan.step || "Learned it ✓");
              lgo.disabled = false; lgo.textContent = "Link & learn";
            })
            .catch(function (e) { HL.toast(e.message, true); lgo.disabled = false; lgo.textContent = "Link & learn"; });
        });
        lrow.appendChild(lurl); lrow.appendChild(lgo);
        lb.appendChild(lrow);
        if (isBuilt) {
          var note = HL.el("p", "wnote", "Linking an outside site replaces this preview. Your built page stays at its address and can be restored above.");
          lb.appendChild(note);
        }
        linkCard.appendChild(lb);
        tools.appendChild(linkCard);

        /* what the AI knows */
        var know = HL.panel("What your AI team knows", profile.configured ? "Learned " + HL.fmtDay(profile.ingestedAt) : "Nothing yet");
        var kb = HL.el("div", "panel-body");
        if (profile.configured) {
          [["Business", profile.name + " · " + profile.businessType],
           ["Tagline", profile.tagline || "—"],
           ["Audience", profile.audience || "—"],
           ["Voice", profile.tone || "—"]].forEach(function (f) {
            var r = HL.el("div", "pf-row");
            r.appendChild(HL.el("span", "pf-label", f[0]));
            r.appendChild(HL.el("span", "pf-val", f[1]));
            kb.appendChild(r);
          });
          if ((profile.services || []).length) {
            var r2 = HL.el("div", "pf-row");
            r2.appendChild(HL.el("span", "pf-label", "Services"));
            var tags = HL.el("div", "pf-tags");
            profile.services.forEach(function (sv) { tags.appendChild(HL.el("span", "pf-tag", sv)); });
            r2.appendChild(tags);
            kb.appendChild(r2);
          }
        } else {
          kb.appendChild(HL.el("p", "sec-intro", "Link your site above, or ask your AI team to build one — either way they'll write in your voice afterwards."));
        }
        know.appendChild(kb);
        tools.appendChild(know);

        root.appendChild(tools);
        return root;
      });
    },
  };

  HL.pages.analytics = {
    title: "Analytics",
    render: function () {
      var days = 30;
      var root = HL.el("div", "ana3");
      function load() {
        return HL.api("/api/stats?days=" + days).then(function (stats) {
          root.innerHTML = "";
          // Home's title, and one quiet 7/30/90 switch for the whole page
          var head = HL.el("div", "ana-head");
          head.appendChild(HL.el("h1", "h3-date", "Analytics"));
          var sw = HL.el("div", "ss-seg");
          [7, 30, 90, 365].forEach(function (d) {
            var b = HL.el("button", d === days ? "on" : "", d === 365 ? "12 months" : d + " days");
            b.type = "button";
            b.addEventListener("click", function () { if (d !== days) { days = d; load(); } });
            sw.appendChild(b);
          });
          head.appendChild(sw);
          root.appendChild(head);
          // social results: followers, views, likes, posts, drafts
          if (HL.socialStats) root.appendChild(HL.socialStats.full(HL.el("div"), { days: days, noSwitch: true }));

          var t = stats.totals;
          var fmtWhen = function (d) {
            return new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
          };

          /* Every box opens. A grid owns one drawer below it; clicking a
             card fills the drawer (day-by-day bars + the actual recent
             items) and slides it open — grid-template-rows 0fr→1fr, so the
             motion is real layout, not a jump cut. Click again to close,
             click a sibling to switch. */
          function section() {
            var wrap = HL.el("div", "ana-sec");
            var grid = HL.el("div", "ana-grid");
            var det = HL.el("div", "ana-detail");
            var inner = HL.el("div", "ana-detail-in");
            det.appendChild(inner);
            wrap.appendChild(grid);
            wrap.appendChild(det);
            return { wrap: wrap, grid: grid, det: det, inner: inner };
          }

          function closeAll() {
            [].forEach.call(root.querySelectorAll(".ana-detail.open"), function (d) { d.classList.remove("open"); });
            [].forEach.call(root.querySelectorAll(".ana-card.sel"), function (c) { c.classList.remove("sel"); });
          }

          function openDetail(sec, card, spec) {
            var wasOpen = card.classList.contains("sel");
            closeAll();
            if (wasOpen) return;
            card.classList.add("sel");

            var box = HL.el("div", "ana-detail-card" + (spec.seriesKey ? "" : " one"));
            if (spec.seriesKey) {
              var left = HL.el("div");
              left.appendChild(HL.el("div", "ana-d-title", "Day by day · last " + days + " days"));
              var bars = HL.el("div", "ana-bars");
              var vv = stats.series.map(function (d) { return d[spec.seriesKey] || 0; });
              var max = Math.max.apply(null, vv.concat([1]));
              vv.forEach(function (v) {
                var b = HL.el("i");
                b.dataset.h = Math.max(2, Math.round((v / max) * 100));
                b.style.height = "2%";
                b.title = v;
                bars.appendChild(b);
              });
              left.appendChild(bars);
              var ax = HL.el("div", "ana-bars-x");
              ax.appendChild(HL.el("span", null, fmtWhen(stats.series[0].day)));
              ax.appendChild(HL.el("span", null, "today"));
              left.appendChild(ax);
              box.appendChild(left);
            }
            var right = HL.el("div");
            right.appendChild(HL.el("div", "ana-d-title", spec.listTitle));
            var list = HL.el("div", "ana-d-list");
            list.appendChild(HL.el("div", "ana-d-empty", "Loading…"));
            right.appendChild(list);
            box.appendChild(right);

            sec.inner.innerHTML = "";
            sec.inner.appendChild(box);
            sec.det.classList.add("open");
            // bars grow as the drawer opens — height is transitioned, so
            // setting the real value one frame later animates it
            requestAnimationFrame(function () {
              [].forEach.call(box.querySelectorAll(".ana-bars i"), function (b) {
                b.style.height = b.dataset.h + "%";
              });
            });

            Promise.resolve().then(spec.rows).then(function (rows) {
              list.innerHTML = "";
              if (!rows || !rows.length) {
                list.appendChild(HL.el("div", "ana-d-empty", spec.empty || "Nothing here for this period yet."));
                return;
              }
              rows.slice(0, 8).forEach(function (r) {
                var el = HL.el("div", "ana-d-row");
                el.appendChild(HL.el("span", "t", r.t));
                if (r.s) el.appendChild(HL.el("span", "s", r.s));
                list.appendChild(el);
              });
            }).catch(function () {
              list.innerHTML = "";
              list.appendChild(HL.el("div", "ana-d-empty", "Couldn't load that just now."));
            });
          }

          function anaCard(sec, label, value, sub, seriesKey, spec) {
            var card = HL.el("div", "ana-card");
            card.appendChild(HL.el("div", "ana-label", label));
            card.appendChild(HL.el("div", "ana-value", String(value)));
            var subEl = HL.el("div", "ana-sub");
            if (seriesKey) {
              var vals = stats.series.map(function (d) { return d[seriesKey] || 0; });
              var half = Math.floor(vals.length / 2);
              var a = vals.slice(0, half).reduce(function (x, y) { return x + y; }, 0);
              var b2 = vals.slice(half).reduce(function (x, y) { return x + y; }, 0);
              var delta = a === 0 ? (b2 > 0 ? 100 : 0) : Math.round(((b2 - a) / a) * 100);
              subEl.innerHTML = (delta ? "<b class='" + (delta > 0 ? "up" : "down") + "'>" + (delta > 0 ? "↑ " : "↓ ") + Math.abs(delta) + "%</b> vs prior · " : "") + HL.esc(sub);
            } else subEl.textContent = sub;
            card.appendChild(subEl);
            if (seriesKey) {
              var spark = HL.el("div", "ana-spark");
              var vv = stats.series.map(function (d) { return d[seriesKey] || 0; });
              var max = Math.max.apply(null, vv.concat([1]));
              var peak = vv.indexOf(Math.max.apply(null, vv));
              vv.slice(-30).forEach(function (v, i2) {
                var bar2 = HL.el("i" + "");
                bar2.style.height = Math.max(8, Math.round((v / max) * 100)) + "%";
                if (i2 === peak && v > 0) bar2.classList.add("hot");
                spark.appendChild(bar2);
              });
              card.appendChild(spark);
            }
            if (spec) {
              spec.seriesKey = seriesKey;
              card.classList.add("can-open");
              card.setAttribute("role", "button");
              card.tabIndex = 0;
              card.appendChild(HL.el("span", "ana-caret", "⌄"));
              card.addEventListener("click", function () { openDetail(sec, card, spec); });
              card.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(sec, card, spec); }
              });
            }
            sec.grid.appendChild(card);
          }

          /* Business, built from Home's parts: the "Your overview" panel, one
             row of key numbers over a plain line of enquiries per day. Click
             it for the day-by-day drawer, same as Home. */
          var word = String(HL.word("leads", "Enquiries"));
          root.appendChild(strSection("Business", days === 365 ? "Last 12 months" : "Last " + days + " days"));
          var main = HL.el("section", "h3-panel h3-main ana-main");
          var nums = HL.el("div", "h3-nums");
          function num(label, value, sub) {
            var c = HL.el("div", "h3-num");
            c.appendChild(HL.el("span", "l", label));
            var v = HL.el("b", null, String(value));
            c.appendChild(v);
            var s = HL.el("span", "s", sub);
            c.appendChild(s);
            nums.appendChild(c);
            return { v: v, s: s };
          }
          num("New " + word.toLowerCase(), strSum(stats.series, "leads"),
            t.conversion === null || t.conversion === undefined ? "No customers from them yet" : t.conversion + "% become customers");
          num(HL.word("appointments", "Appointments"), t.appointments, (t.upcoming || 0) + " coming up");
          num("Automations run", strSum(stats.series, "automations"), "In this period");
          var last = num("Open tasks", "—", "Waiting on you");
          main.appendChild(nums);
          main.appendChild(strChart(stats.series, "leads", 110));
          main.appendChild(strAxis(stats.series));
          main.addEventListener("click", function () {
            strSeriesDrawer(stats, "leads", "New " + word.toLowerCase(), "#/crm", word, [
              ["Appointments", t.appointments], ["Coming up", t.upcoming || 0], ["Automations run", strSum(stats.series, "automations")]],
              days === 365 ? "Last 12 months" : "Last " + days + " days");
          });
          root.appendChild(main);
          // the fourth number: AI spend for HQ, open tasks for everyone else
          if (HL.user && HL.user.role === "admin") {
            HL.api("/api/budget").then(function (bud) {
              last.v.parentNode.querySelector(".l").textContent = "AI spend";
              last.v.textContent = "A$" + Number(bud.spent || 0).toFixed(2);
              last.s.textContent = "of A$" + Number(bud.cap || 50).toFixed(0) + " this month";
            }).catch(function () {});
          } else {
            HL.api("/api/tasks").then(function (ts) {
              last.v.textContent = String((ts || []).filter(function (x) { return x.status !== "done"; }).length);
            }).catch(function () {});
          }

          /* -- what's working: the learning loop, honest about its data -- */
          var ip = HL.panel("What's working", "The team reads this and shapes new content toward it");
          ip.style.marginTop = "16px";
          HL.api("/api/insights").then(function (out) {
            var ins = out.insights, comps = out.competitors || [];
            if (ins.hasData) {
              var wins = HL.el("div", "ins-wins");
              [["Best type", ins.byKind], ["Best platform", ins.byPlatform], ["Best time", ins.byHour]].forEach(function (pair) {
                var top = (pair[1] || [])[0];
                if (!top) return;
                var w = HL.el("div", "ins-win");
                w.appendChild(HL.el("span", null, pair[0]));
                w.appendChild(HL.el("b", null, String(top.key)));
                wins.appendChild(w);
              });
              ip.appendChild(wins);
            }
            (ins.recommendations || []).slice(0, 3).forEach(function (t) {
              var r = HL.el("div", "ins-reco");
              r.innerHTML = "<span class='ins-spark'>•</span>" + HL.esc(t);
              ip.appendChild(r);
            });

            /* -- competitors: researched from their real websites (Dec 12).
               Home's parts: a hairline heading, one plain card each, with a
               link to their site, strengths, risks to you, your edge and what
               to do. Anything not compared yet says so and can be refreshed. -- */
            var cp = HL.el("div", "comp3");
            var fold = HL.el("details", "comp3-fold");
            var sum = HL.el("summary", "h3-sec comp3-sum");
            sum.appendChild(HL.el("h2", null, "Competition"));
            sum.appendChild(HL.el("span", null, comps.length ? comps.length + " studied · from their real websites" : "None yet"));
            sum.appendChild(HL.el("i", "comp3-chev", "›"));
            fold.appendChild(sum);
            var chd = HL.el("div", "comp3-tools");
            var addRow = HL.el("form", "comp3-add");
            var cu = HL.input("Add one: competitor-website.com.au");
            var cb = HL.el("button", "ss-btn", "Study");
            cb.type = "submit";
            var findB = HL.el("button", "ss-btn", "Find them for me");
            findB.type = "button";
            findB.addEventListener("click", function () {
              findB.disabled = true; findB.textContent = "Checking real sites…";
              HL.post("/api/competitors/find", {}).then(function () {
                HL.toast("Darcy's on it. Each one's real website gets read first. Back in a minute or two.");
                setTimeout(function () { HL.navigate(); }, 75000);
              }).catch(function (e2) { HL.toast(e2.message, true); findB.disabled = false; findB.textContent = "Find them for me"; });
            });
            addRow.appendChild(cu); addRow.appendChild(cb); addRow.appendChild(findB);
            addRow.addEventListener("submit", function (ev) {
              ev.preventDefault();
              if (!cu.value.trim()) return;
              cb.disabled = true; cb.textContent = "Studying&";
              var scan = HL.el("div", "comp-scan");
              scan.innerHTML = "<div class=\"cs-page\"><i></i><i></i><i></i><i></i><b class=\"cs-beam\"></b></div><p>Darcy is reading " + HL.esc(cu.value.trim()) + "<span class=\"cs-dots\"></span></p><small>Strengths, prices, gaps and what you can do better</small>";
              addRow.after(scan);
              HL.post("/api/competitors", { url: cu.value.trim() })
                .then(function () { HL.toast("Studied them"); HL.navigate(); })
                .catch(function (e2) { scan.remove(); HL.toast(e2.message, true); cb.disabled = false; cb.textContent = "Study"; });
            });
            chd.appendChild(addRow);
            var compRoot = cp;
            cp.appendChild(fold);
            var foldBody = HL.el("div", "comp3-body");
            fold.appendChild(foldBody);
            foldBody.appendChild(chd);
            cp = foldBody;
            root.appendChild(compRoot);
            if (!comps.length) {
              var none = HL.el("section", "h3-panel comp3-card");
              none.appendChild(HL.el("p", "ss-empty", "No competitors yet. Add one's website above, or tap Find them for me."));
              cp.appendChild(none);
            }
            comps.forEach(function (c) {
              var host = ""; try { host = new URL(c.url).hostname.replace(/^www\./, ""); } catch (e) { host = c.url; }
              var analysed = c.analysed !== false && ((c.strengths || []).length || (c.gaps || []).length || (c.risks || []).length) && !/needs the live engine/.test(c.takeaway || "");
              var card = HL.el("section", "h3-panel comp3-card");
              var top = HL.el("div", "comp3-top");
              var ic = HL.el("img", "comp3-ic"); ic.alt = ""; ic.loading = "lazy";
              ic.src = "/api/favicon?domain=" + encodeURIComponent(host);
              ic.onerror = function () { ic.remove(); };
              top.appendChild(ic);
              var nm = HL.el("div", "comp3-nm");
              nm.appendChild(HL.el("b", null, c.name || host));
              var link = HL.el("a", "comp3-link", host + " ↗"); link.href = c.url; link.target = "_blank"; link.rel = "noopener noreferrer";
              nm.appendChild(link);
              top.appendChild(nm);
              var meta = HL.el("div", "comp3-meta");
              meta.appendChild(HL.el("span", null, (c.pagesRead || 0) + " pages read" + (c.at ? " · " + fmtWhen(c.at) : "")));
              var rf = HL.el("button", "ss-btn", "Refresh"); rf.type = "button";
              rf.addEventListener("click", function () {
                rf.disabled = true; rf.textContent = "Reading…";
                HL.post("/api/competitors", { url: c.url }).then(function () { HL.navigate(); })
                  .catch(function (e2) { HL.toast(e2.message, true); rf.disabled = false; rf.textContent = "Refresh"; });
              });
              var rm = HL.el("button", "ss-btn comp3-rm", "Remove"); rm.type = "button";
              rm.addEventListener("click", function () {
                HL.api("/api/competitors?url=" + encodeURIComponent(c.url), { method: "DELETE" }).then(function () { card.remove(); });
              });
              meta.appendChild(rf); meta.appendChild(rm);
              top.appendChild(meta);
              card.appendChild(top);
              if (c.offer) card.appendChild(HL.el("p", "comp3-offer", c.offer));
              var facts = [];
              if (c.audience) facts.push(["Sells to", c.audience]);
              if (c.pricing) facts.push(["Pricing", c.pricing]);
              if (facts.length) {
                var fr = HL.el("div", "comp3-facts");
                facts.forEach(function (f) { var x = HL.el("span"); x.appendChild(HL.el("i", null, f[0])); x.appendChild(document.createTextNode(f[1])); fr.appendChild(x); });
                card.appendChild(fr);
              }
              if (!analysed) {
                card.appendChild(HL.el("p", "comp3-wait", "Not compared yet. Tap Refresh and Darcy reads their site again and compares it with yours."));
              } else {
                var cols = HL.el("div", "comp3-cols");
                [["Their strengths", c.strengths, "s"], ["Risks to you", c.risks, "r"], ["Your edge", c.gaps, "e"]].forEach(function (col) {
                  var box = HL.el("div", "comp3-col " + col[2]);
                  box.appendChild(HL.el("h4", null, col[0]));
                  var items = col[1] || [];
                  if (!items.length) box.appendChild(HL.el("p", "comp3-none", col[2] === "r" ? "Refresh to check" : "None found"));
                  var ul = HL.el("ul");
                  items.forEach(function (t) { ul.appendChild(HL.el("li", null, t)); });
                  box.appendChild(ul);
                  cols.appendChild(box);
                });
                card.appendChild(cols);
                if (c.takeaway) {
                  var tk = HL.el("div", "comp3-do");
                  tk.appendChild(HL.el("i", null, "What to do"));
                  tk.appendChild(HL.el("p", null, c.takeaway));
                  card.appendChild(tk);
                }
              }
              cp.appendChild(card);
            });
          }).catch(function () {});
          root.appendChild(ip);

          /* Live numbers from the apps this business connected: Google
             Analytics, Search Console, the inbox, the books, the till. Read
             fresh each visit; a card only appears for a real connection. */
          var live = HL.el("div", "cxd");
          root.appendChild(live);
          var money = function (n, cur) {
            try { return new Intl.NumberFormat("en-AU", { style: "currency", currency: cur || "AUD", maximumFractionDigits: 0 }).format(n || 0); }
            catch (e) { return "$" + Math.round(n || 0).toLocaleString("en-AU"); }
          };
          var num = function (n) { return Math.round(n || 0).toLocaleString("en-AU"); };
          var CARDS = {
            ga: ["ga", "Google Analytics", function (d) { return [num(d.visitors) + " visitors", num(d.sessions) + " visits · " + num(d.views) + " page views"]; }],
            gsc: ["gsc", "Google Search", function (d) { return [num(d.clicks) + " clicks", num(d.impressions) + " times shown on Google" + (d.position ? " · average spot " + d.position : "")]; }],
            gmail: ["gmail", "Gmail", function (d) { return [num(d.unread) + " unread", "in " + (d.label || "your inbox")]; }],
            outlook: ["outlook", "Outlook", function (d) { return [num(d.unread) + " unread", "in " + (d.label || "your inbox")]; }],
            xero: ["xero", "Xero", function (d) { return [money(d.income), "income · " + (d.label || "")]; }],
            quickbooks: ["quickbooks", "QuickBooks", function (d) { return [money(d.income), "income · " + (d.label || "")]; }],
            square: ["square", "Square", function (d) { return [money(d.income, d.currency), num(d.payments) + " card payments" + (d.partial ? " (first 1,000)" : "")]; }],
          };
          HL.api("/api/connected-data").then(function (data) {
            Object.keys(CARDS).forEach(function (id) {
              var d = data && data[id];
              if (!d) return;
              var c = CARDS[id], card = HL.el("div", "cxd-card" + (d.ok ? "" : " err"));
              var top = HL.el("div", "cxd-top");
              top.innerHTML = cxIcon(c[0]);
              top.appendChild(HL.el("span", null, c[1]));
              if (d.period) top.appendChild(HL.el("small", null, d.period));
              card.appendChild(top);
              if (d.ok) {
                var v = c[2](d);
                card.appendChild(HL.el("div", "cxd-big", v[0]));
                card.appendChild(HL.el("div", "cxd-sub", v[1]));
              } else {
                card.appendChild(HL.el("div", "cxd-sub", "Couldn't read it just now: " + d.error));
              }
              live.appendChild(card);
            });
          }).catch(function () {});

          var missing = HL.el("p", "sec-intro");
          missing.style.marginTop = "14px";
          missing.innerHTML = "Connect Google Analytics, Search Console, your inbox and your books on <a href='#/integrations' style='color:var(--accent-ink);font-weight:600'>Connections</a> and their real numbers show up here. Only ever real data.";
          root.appendChild(missing);
          return root;
        });
      }
      return load();
    },
  };

  /* ================= CONNECTIONS — app gallery (Dec 11 redesign) =================
     Every app as a card in a grid, grouped by what it does for the business,
     with search and an All / Connected switch. The rule hasn't changed:
     nothing says Connected unless the server says it really is. All the
     actions are the same ones the old list ran — this is only the look. */
  // Official brand marks (Simple Icons paths; Gmail, Analytics and Microsoft in
  // their real colours). All on one padded canvas so they read the same size.
  var CX_EXTRA_ICONS = {
    "xero": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#13B5EA\" d=\"M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm6.585 14.655c-1.485 0-2.69-1.206-2.69-2.689 0-1.485 1.207-2.691 2.69-2.691 1.485 0 2.69 1.207 2.69 2.691s-1.207 2.689-2.69 2.689zM7.53 14.644c-.099 0-.192-.041-.267-.116l-2.043-2.04-2.052 2.047c-.069.068-.16.108-.258.108-.202 0-.368-.166-.368-.368 0-.099.04-.191.111-.263l2.04-2.05-2.038-2.047c-.075-.069-.113-.162-.113-.261 0-.203.166-.366.368-.366.098 0 .188.037.258.105l2.055 2.048 2.048-2.045c.069-.071.162-.108.26-.108.211 0 .375.165.375.366 0 .098-.029.188-.104.258l-2.056 2.055 2.055 2.051c.068.069.104.16.104.258 0 .202-.165.368-.365.368h-.01zm8.017-4.591c-.796.101-.882.476-.882 1.404v2.787c0 .202-.165.366-.366.366-.203 0-.367-.165-.368-.366v-4.53c0-.204.16-.366.362-.366.166 0 .316.125.346.289.27-.209.6-.317.93-.317h.105c.195 0 .359.165.359.368 0 .201-.164.352-.375.359 0 0-.09 0-.164.008l.053-.002zm-3.091 2.205H8.625c0 .019.003.037.006.057.02.105.045.211.083.31.194.531.765 1.275 1.829 1.29.33-.003.631-.086.9-.229.21-.12.391-.271.525-.428.045-.058.09-.112.12-.168.18-.229.405-.186.54-.083.164.135.18.391.045.57l-.016.016c-.21.27-.435.495-.689.66-.255.164-.525.284-.811.345-.33.09-.645.104-.975.06-1.095-.135-2.01-.93-2.28-2.01-.06-.21-.09-.42-.09-.645 0-.855.421-1.695 1.125-2.205.885-.615 2.085-.66 3-.075.63.405 1.035 1.021 1.185 1.771.075.419-.21.794-.734.81l.068-.046zm6.129-2.223c-1.064 0-1.931.865-1.931 1.931 0 1.064.866 1.931 1.931 1.931s1.931-.867 1.931-1.931c0-1.065-.866-1.933-1.931-1.933v.002zm0 2.595c-.367 0-.666-.297-.666-.666 0-.367.3-.665.666-.665.367 0 .667.299.667.665 0 .369-.3.667-.667.666zm-8.04-2.603c-.91 0-1.672.623-1.886 1.466v.03h3.776c-.203-.855-.973-1.494-1.891-1.494v-.002z\"/></svg>",
    "quickbooks": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#2CA01C\" d=\"M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm.642 4.1335c.9554 0 1.7296.776 1.7296 1.7332v9.0667h1.6c1.614 0 2.9275-1.3156 2.9275-2.933 0-1.6173-1.3136-2.9333-2.9276-2.9333h-.6654V7.3334h.6654c2.5722 0 4.6577 2.0897 4.6577 4.667 0 2.5774-2.0855 4.6666-4.6577 4.6666H12.642zM7.9837 7.333h3.3291v12.533c-.9555 0-1.73-.7759-1.73-1.7332V9.0662H7.9837c-1.6146 0-2.9277 1.316-2.9277 2.9334 0 1.6175 1.3131 2.9333 2.9277 2.9333h.6654v1.7332h-.6654c-2.5725 0-4.6577-2.0892-4.6577-4.6665 0-2.5771 2.0852-4.6666 4.6577-4.6666Z\"/></svg>",
    "square": "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M4.01 0A4.01 4.01 0 000 4.01v15.98c0 2.21 1.8 4 4.01 4.01h15.98C22.2 24 24 22.2 24 19.99V4A4.01 4.01 0 0019.99 0H4zm1.62 4.36h12.74c.7 0 1.26.57 1.26 1.27v12.74c0 .7-.56 1.27-1.26 1.27H5.63c-.7 0-1.26-.57-1.26-1.27V5.63a1.27 1.27 0 011.26-1.27zm3.83 4.35a.73.73 0 00-.73.73v5.09c0 .4.32.72.72.72h5.1a.73.73 0 00.73-.72V9.44a.73.73 0 00-.73-.73h-5.1Z\"/></svg>",
    "gsc": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#458CF5\" d=\"M8.548 1.156L6.832 2.872v1.682h1.716zm0 3.398v.035H6.832v-.035H3.386L0 7.844v3.577h2.826V8.94c0-.525.429-.954.954-.954h16.476c.525 0 .954.43.954.954v2.48h2.754V7.844l-3.386-3.29H17.3v.035h-1.717v-.035zm7.035 0H17.3V2.872l-1.717-1.716zM8.679 1.188V2.84h6.773V1.188zm11.471 7.07a.834.834 0 00-.132.01l-.543.002c-5.216.014-10.432-.008-15.648.01-.435-.063-.794.436-.716.883v2.264h17.812c-.016-.888.045-1.782-.034-2.666-.104-.342-.427-.502-.739-.502zm-15.422.634a.689.698 0 01.689.698.689.698 0 01-.689.697.689.698 0 01-.688-.697.689.698 0 01.688-.698zm2.134 0a.689.698 0 01.689.698.689.698 0 01-.689.697.689.698 0 01-.688-.697.689.698 0 01.688-.698zM.036 11.645v9.156c0 1.05.858 1.908 1.907 1.908h.883V11.645zm21.174 0v11.064h.882c1.05 0 1.908-.858 1.908-1.908v-9.156zM4.057 13.133v6.85h6.137v-6.85zm13.243.021v3.777l-1.708.977-1.708-.977v-3.758a4.006 4.006 0 000 7.23v2.441h3.457v-2.442a4.006 4.006 0 00-.041-7.248zm-13.243 8.26v1.43h7.925v-1.43z\"/></svg>",
    "gbp": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#4285F4\" d=\"M3.273 1.636c-.736 0-1.363.492-1.568 1.16L0 9.272c0 1.664 1.336 3 3 3a3 3 0 003-3c0 1.664 1.336 3 3 3a3 3 0 003-3c0 1.65 1.35 3 3 3 1.664 0 3-1.336 3-3 0 1.664 1.336 3 3 3s3-1.336 3-3l-1.705-6.476a1.646 1.646 0 00-1.568-1.16zm8.729 9.326c-.604 1.063-1.703 1.81-3.002 1.81-1.304 0-2.398-.747-3-1.806-.604 1.06-1.702 1.806-3 1.806-.484 0-.944-.1-1.363-.277v8.232c0 .9.736 1.637 1.636 1.637h17.454c.9 0 1.636-.737 1.636-1.637v-8.232a3.48 3.48 0 01-1.363.277c-1.304 0-2.398-.746-3-1.804-.602 1.058-1.696 1.804-3 1.804-1.299 0-2.394-.75-2.998-1.81zm5.725 3.765c.808 0 1.488.298 2.007.782l-.859.859a1.623 1.623 0 00-1.148-.447c-.98 0-1.772.827-1.772 1.806 0 .98.792 1.807 1.772 1.807.882 0 1.485-.501 1.615-1.191h-1.615v-1.16h2.826c.035.196.054.4.054.613 0 1.714-1.147 2.931-2.88 2.931a3 3 0 010-6z\"/></svg>",
    "outlook": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#0078D4\" d=\"M7.88 12.04q0 .45-.11.87-.1.41-.33.74-.22.33-.58.52-.37.2-.87.2t-.85-.2q-.35-.21-.57-.55-.22-.33-.33-.75-.1-.42-.1-.86t.1-.87q.1-.43.34-.76.22-.34.59-.54.36-.2.87-.2t.86.2q.35.21.57.55.22.34.31.77.1.43.1.88zM24 12v9.38q0 .46-.33.8-.33.32-.8.32H7.13q-.46 0-.8-.33-.32-.33-.32-.8V18H1q-.41 0-.7-.3-.3-.29-.3-.7V7q0-.41.3-.7Q.58 6 1 6h6.5V2.55q0-.44.3-.75.3-.3.75-.3h12.9q.44 0 .75.3.3.3.3.75V10.85l1.24.72h.01q.1.07.18.18.07.12.07.25zm-6-8.25v3h3v-3zm0 4.5v3h3v-3zm0 4.5v1.83l3.05-1.83zm-5.25-9v3h3.75v-3zm0 4.5v3h3.75v-3zm0 4.5v2.03l2.41 1.5 1.34-.8v-2.73zM9 3.75V6h2l.13.01.12.04v-2.3zM5.98 15.98q.9 0 1.6-.3.7-.32 1.19-.86.48-.55.73-1.28.25-.74.25-1.61 0-.83-.25-1.55-.24-.71-.71-1.24t-1.15-.83q-.68-.3-1.55-.3-.92 0-1.64.3-.71.3-1.2.85-.5.54-.75 1.3-.25.74-.25 1.63 0 .85.26 1.56.26.72.74 1.23.48.52 1.17.81.69.3 1.56.3zM7.5 21h12.39L12 16.08V17q0 .41-.3.7-.29.3-.7.3H7.5zm15-.13v-7.24l-5.9 3.54Z\"/></svg>",
    "resend": "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M14.679 0c4.648 0 7.413 2.765 7.413 6.434s-2.765 6.434-7.413 6.434H12.33L24 24h-8.245l-8.88-8.44c-.636-.588-.93-1.273-.93-1.86 0-.831.587-1.565 1.713-1.883l4.574-1.224c1.737-.465 2.936-1.81 2.936-3.572 0-2.153-1.761-3.4-3.939-3.4H0V0z\"/></svg>",
    "github": "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12\"/></svg>",
    "gcal": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#4285F4\" d=\"M18.316 5.684H24v12.632h-5.684V5.684zM5.684 24h12.632v-5.684H5.684V24zM18.316 5.684V0H1.895A1.894 1.894 0 0 0 0 1.895v16.421h5.684V5.684h12.632zm-7.207 6.25v-.065c.272-.144.5-.349.687-.617s.279-.595.279-.982c0-.379-.099-.72-.3-1.025a2.05 2.05 0 0 0-.832-.714 2.703 2.703 0 0 0-1.197-.257c-.6 0-1.094.156-1.481.467-.386.311-.65.671-.793 1.078l1.085.452c.086-.249.224-.461.413-.633.189-.172.445-.257.767-.257.33 0 .602.088.816.264a.86.86 0 0 1 .322.703c0 .33-.12.589-.36.778-.24.19-.535.284-.886.284h-.567v1.085h.633c.407 0 .748.109 1.02.327.272.218.407.499.407.843 0 .336-.129.614-.387.832s-.565.327-.924.327c-.351 0-.651-.103-.897-.311-.248-.208-.422-.502-.521-.881l-1.096.452c.178.616.505 1.082.977 1.401.472.319.984.478 1.538.477a2.84 2.84 0 0 0 1.293-.291c.382-.193.684-.458.902-.794.218-.336.327-.72.327-1.149 0-.429-.115-.797-.344-1.105a2.067 2.067 0 0 0-.881-.689zm2.093-1.931l.602.913L15 10.045v5.744h1.187V8.446h-.827l-2.158 1.557zM22.105 0h-3.289v5.184H24V1.895A1.894 1.894 0 0 0 22.105 0zm-3.289 23.5l4.684-4.684h-4.684V23.5zM0 22.105C0 23.152.848 24 1.895 24h3.289v-5.184H0v3.289z\"/></svg>",
    "gmail": "<svg viewBox=\"49 36 94 78\"><path fill=\"#4285f4\" d=\"M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6\"/><path fill=\"#34a853\" d=\"M120 108h14c3.32 0 6-2.69 6-6V59l-20 15\"/><path fill=\"#fbbc04\" d=\"M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2\"/><path fill=\"#ea4335\" d=\"M72 74V48l24 18 24-18v26L96 92\"/><path fill=\"#c5221f\" d=\"M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2\"/></svg>",
    "ga": "<svg viewBox=\"-1 -1 26 26\"><rect x=\"16\" y=\"1\" width=\"6.4\" height=\"22\" rx=\"3.2\" fill=\"#F9AB00\"/><rect x=\"8.8\" y=\"8.6\" width=\"6.4\" height=\"14.4\" rx=\"3.2\" fill=\"#E37400\"/><circle cx=\"4.8\" cy=\"19.8\" r=\"3.2\" fill=\"#E37400\"/></svg>",
    "microsoft": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#F25022\" d=\"M1 1h10.5v10.5H1z\"/><path fill=\"#7FBA00\" d=\"M12.5 1H23v10.5H12.5z\"/><path fill=\"#00A4EF\" d=\"M1 12.5h10.5V23H1z\"/><path fill=\"#FFB900\" d=\"M12.5 12.5H23V23H12.5z\"/></svg>",
    "email": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#3E7BEA\" d=\"M2 6.5A2.5 2.5 0 0 1 4.5 4h15A2.5 2.5 0 0 1 22 6.5v.6l-10 6.2L2 7.1z\"/><path fill=\"#2F64C8\" d=\"M2 9.3l9.47 5.87a1 1 0 0 0 1.06 0L22 9.3v8.2a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5z\"/></svg>",
    "ghl": "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#FFBC00\" d=\"M2.5 9.5 5.8 5l3.3 4.5H7.1V21H4.5V9.5z\"/><path fill=\"#188BF6\" d=\"M8.7 7.5 12 3l3.3 4.5h-2V21h-2.6V7.5z\"/><path fill=\"#37CA37\" d=\"M14.9 5.5 18.2 1l3.3 4.5h-2V21h-2.6V5.5z\"/></svg>",
    "videoai": "<svg viewBox=\"1.5 1.5 22 22\"><defs><linearGradient id=\"cx-vai\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#8B5CF6\"/><stop offset=\"1\" stop-color=\"#E84393\"/></linearGradient></defs><path fill=\"url(#cx-vai)\" d=\"M4 6.2C4 4.4 5.95 3.3 7.5 4.2l11.3 6.6c1.53.9 1.53 3.1 0 4L7.5 21.4C5.95 22.3 4 21.2 4 19.4z\"/><path fill=\"#fff\" d=\"m10.2 9.6.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z\"/></svg>",
    "plug": "<svg viewBox=\"-1 -1 26 26\" fill=\"none\" stroke=\"#8E8E93\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 2v5M15 2v5M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0zM12 16v6\"/></svg>",
  };
  var CX_ALIAS = { google: "gbp", "google-app": "gword", smtp: "email", "xero-app": "xero", "intuit-app": "quickbooks", "microsoft-app": "microsoft" };
  function cxIcon(id) {
    var k = CX_ALIAS[id] || id;
    if (k === "gword") return HL.BRAND_ICONS.google;
    return CX_EXTRA_ICONS[k] || (HL.BRAND_ICONS && HL.BRAND_ICONS[k]) || CX_EXTRA_ICONS.plug;
  }

  HL.pages.integrations = {
    title: "Connections",
    render: function () {
      var isAdmin = HL.user && HL.user.role === "admin";
      var reqs = [HL.api("/api/integrations")];
      // Webhooks (admin plumbing) and the apps we hold credentials for. Both
      // are allowed to fail without taking the page down with them.
      reqs.push(isAdmin ? HL.api("/api/connectors").catch(function () { return []; }) : Promise.resolve([]));
      reqs.push(HL.api("/api/apps").catch(function () { return []; }));
      return Promise.all(reqs).then(function (out) {
        var ints = out[0], conns = out[1], apps = out[2] || [];
        var root = HL.el("div", "cx");
        function refresh() { HL.navigate(); }

        var CATS = [
          ["social", "Social media", "Where your posts go. You approve each one on the platform's own screen; we never see a password."],
          ["site", "Website & search", "Who visits your site and how people find you on Google."],
          ["mail", "Email & messages", "Your inbox, WhatsApp and phone, so your team can answer customers."],
          ["money", "Sales & payments", "Real income from your books, till and online store."],
          ["cal", "Bookings & calendar", "Appointments go straight into your calendar."],
          ["engine", "Running underneath", "Managed by HarperLinks."],
          ["hq", "HarperLinks HQ", "Ours, not the customer's. Set once, and they cover every account."],
        ];
        var APP_CAT = { ga: "site", gsc: "site", wordpress: "site", gmail: "mail", outlook: "mail", whatsapp: "mail", twilio: "mail",
          xero: "money", quickbooks: "money", square: "money", shopify: "money", gcal: "cal" };

        /* One shape for both kinds of card: the socials (connected through
           the publishing engine) and the apps we hold sign-ins for. */
        var items = [];
        // The rest of this list (calendar, Stripe, Shopify…) are the same apps
        // the /api/apps cards below already cover, with real setup behind them.
        ints.filter(function (it) { return /^(social|engine|other)$/.test(it.group); }).forEach(function (it) {
          items.push({
            kind: "int", raw: it, id: it.id, name: it.name,
            cat: it.group === "engine" ? "engine" : "social",
            on: !!it.connected, soon: !!it.soon,
            blocked: !it.connected && !it.connectable && !it.soon,
            desc: it.desc,
            note: it.connected && it.detail ? it.detail : (!it.connected && !it.connectable && !it.soon && it.how ? it.how : ""),
          });
        });
        apps.forEach(function (a) {
          items.push({
            kind: "app", raw: a, id: a.id, name: a.name.replace(/ \(HQ\)$/, ""),
            cat: a.group === "hq" ? "hq" : (APP_CAT[a.id] || "site"),
            on: !!a.configured, soon: false, blocked: !!a.blockedBy,
            desc: a.description,
            note: a.blockedBy ? a.blockedReason : (a.configured && (a.warnings || []).length ? a.warnings[0] : ""),
          });
        });

        /* ---- the top ---- */
        var head = HL.el("div", "cx-head");
        var ht = HL.el("div");
        ht.appendChild(HL.el("h2", null, "Connect your apps"));
        ht.appendChild(HL.el("p", null, "Plug in the tools your business already uses, and your AI team works with them. Nothing shows as connected unless it really is."));
        head.appendChild(ht);
        var tools = HL.el("div", "cx-tools");
        var sw = HL.el("label", "cx-search");
        sw.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>';
        var q = document.createElement("input");
        q.type = "search"; q.placeholder = "Search apps"; q.setAttribute("aria-label", "Search apps");
        sw.appendChild(q);
        tools.appendChild(sw);
        var tabs = HL.el("div", "cx-tabs");
        var view = "all";
        var tAll = HL.el("button", "on", "All"), tOn = HL.el("button");
        tAll.type = tOn.type = "button";
        var onCount = items.filter(function (i) { return i.on; }).length;
        tOn.innerHTML = "Connected<b>" + onCount + "</b>";
        [tAll, tOn].forEach(function (b, n) {
          b.addEventListener("click", function () {
            view = n ? "on" : "all";
            tAll.classList.toggle("on", !n); tOn.classList.toggle("on", !!n);
            draw();
          });
          tabs.appendChild(b);
        });
        tools.appendChild(tabs);
        head.appendChild(tools);
        root.appendChild(head);

        var body = HL.el("div");
        root.appendChild(body);
        var hooks = isAdmin ? webhooks() : null;
        if (hooks) root.appendChild(hooks);

        /* ---- one card ---- */
        function primary(item) {
          var it = item.raw;
          if (item.kind === "app") {
            if (it.blockedBy) return isAdmin ? function () { HL.ConnectorSetup.open(it.blockedBy, refresh); } : null;
            return function () { HL.ConnectorSetup.open(it.id, refresh); };
          }
          if (it.connectable && !it.connected) return function () { HL.connectSocial(it, refresh); };
          if (item.blocked && isAdmin) {
            return function () {
              if (it.group === "social") return HL.ConnectorSetup.showGuide("ghl-scopes", "Switch the Connect buttons on");
              var b = HL.el("div"), p = HL.el("p", null, it.how);
              p.style.cssText = "color:var(--muted);font-size:13.5px;line-height:1.6";
              b.appendChild(p);
              HL.modal(it.name, b);
            };
          }
          return null;
        }

        function tile(item, i, sharedNote) {
          var it = item.raw;
          var t = HL.el("div", "cx-tile" + (item.on ? " on" : "") + (item.soon ? " soon" : ""));
          t.style.setProperty("--i", i);
          var go = primary(item);
          if (go) {
            t.tabIndex = 0; t.setAttribute("role", "button");
            t.setAttribute("aria-label", item.name);
            t.addEventListener("click", function (e) { if (!e.target.closest("button")) go(); });
            t.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target === t) { e.preventDefault(); go(); } });
          } else if (!item.soon) t.style.cursor = "default";

          var top = HL.el("div", "cx-top");
          var logo = HL.el("div", "cx-logo");
          logo.innerHTML = cxIcon(item.id);
          top.appendChild(logo);
          var badge = item.on ? ["on", "Connected"] : item.soon ? ["", "Coming soon"] : item.blocked ? ["wait", isAdmin ? "Needs setup" : "Almost ready"] : null;
          if (badge) {
            var bd = HL.el("span", "cx-badge " + badge[0]);
            bd.innerHTML = "<i></i>" + badge[1];
            top.appendChild(bd);
          }
          t.appendChild(top);
          t.appendChild(HL.el("div", "cx-name", item.name));
          t.appendChild(HL.el("div", "cx-desc", item.desc || ""));
          if (item.note && item.note !== sharedNote && !(item.on && item.kind === "int" && it.accounts && it.accounts.length)) {
            t.appendChild(HL.el("div", "cx-note", item.note));
          }

          var foot = HL.el("div", "cx-foot");
          // Who it's connected as, so nobody has to guess where posts or
          // replies go: their picture and name, or the account's address.
          if (item.on && item.kind === "int" && it.accounts && it.accounts.length) {
            var a0 = it.accounts[0], who = HL.el("div", "cx-who"), av = HL.el("span", "av");
            var initial = String(a0.name || a0.username || "?").trim().charAt(0).toUpperCase();
            if (a0.avatar) {
              var img = document.createElement("img");
              img.alt = ""; img.src = "/api/connect/avatar/" + encodeURIComponent(a0.id);
              img.onerror = function () { av.textContent = initial; img.remove(); };
              av.appendChild(img);
            } else av.textContent = initial;
            who.appendChild(av);
            who.appendChild(HL.el("span", null, a0.username ? "@" + String(a0.username).replace(/^@/, "") : (a0.name || "Connected")));
            foot.appendChild(who);
            // Makeover: appears once a social account is connected; it pops
            // in with a shine the first time so the owner notices it.
            var mkId = it.id === "tiktok-business" ? "tiktok" : it.id;
            if (["instagram", "tiktok", "youtube", "facebook"].indexOf(mkId) !== -1 && HL.openMakeover) {
              var mk = HL.el("button", "cx-mk", "Makeover");
              mk.type = "button";
              try { if (!localStorage.getItem("mk-seen-" + mkId)) { mk.classList.add("fresh"); localStorage.setItem("mk-seen-" + mkId, "1"); } } catch (e) {}
              mk.addEventListener("click", function () { HL.openMakeover(mkId); });
              var mkRow = HL.el("div", "cx-mk-row");
              mkRow.appendChild(mk);
              t.appendChild(mkRow);
            }
            var dis = HL.el("button", "cx-btn ghost", "Disconnect");
            dis.type = "button";
            dis.addEventListener("click", function () {
              if (!confirm("Disconnect " + a0.name + " from " + it.name + "?\n\nScheduled posts to it will go back to preview mode.")) return;
              dis.disabled = true;
              HL.api("/api/connect/account/" + encodeURIComponent(a0.id), { method: "DELETE" })
                .then(function () { HL.toast(it.name + " disconnected"); refresh(); })
                .catch(function (e) { HL.toast(e.message, true); dis.disabled = false; });
            });
            foot.appendChild(dis);
          } else {
            if (item.on && it.connectedAs) {
              var w2 = HL.el("div", "cx-who");
              w2.appendChild(HL.el("span", null, it.connectedAs));
              foot.appendChild(w2);
            }
            if (item.kind === "int" && it.group === "social" && HL.ConnectorSetup.hasGuide("social-" + it.id)) {
              var qb = HL.el("button", "cx-help", "?");
              qb.type = "button"; qb.title = "How to connect " + it.name;
              qb.setAttribute("aria-label", "How to connect " + it.name);
              qb.addEventListener("click", function () { HL.ConnectorSetup.showGuide("social-" + it.id, "Connecting " + it.name); });
              foot.appendChild(qb);
            }
            var label = !go ? null
              : item.kind === "app" ? (it.blockedBy ? "Fix this" : item.on ? "Manage" : "Connect")
              : item.blocked ? "Fix this" : "Connect";
            if (label) {
              var b = HL.el("button", "cx-btn" + (item.on || label === "Fix this" ? " ghost" : ""), label);
              b.type = "button";
              b.addEventListener("click", go);
              foot.appendChild(b);
            }
          }
          t.appendChild(foot);
          return t;
        }

        /* ---- the grid, redrawn on every search keystroke or tab ---- */
        function draw() {
          var term = q.value.trim().toLowerCase();
          body.innerHTML = "";
          var shown = 0, n = 0;
          CATS.forEach(function (c) {
            var all = items.filter(function (i) { return i.cat === c[0]; });
            if (!all.length) return;
            var list = all.filter(function (i) {
              if (view === "on" && !i.on) return false;
              if (!term) return true;
              return (i.name + " " + (i.desc || "") + " " + c[1]).toLowerCase().indexOf(term) !== -1;
            });
            if (!list.length) return;
            // Connected first, then the ones you can act on, then the waiting.
            var rank = function (i) { return i.on ? 0 : i.soon ? 3 : i.blocked ? 2 : 1; };
            list.sort(function (a, b) { return rank(a) - rank(b) || a.name.localeCompare(b.name); });

            var sec = HL.el("section", "cx-sec");
            var h = HL.el("div", "cx-sec-h");
            h.appendChild(HL.el("h3", null, c[1]));
            var done = all.filter(function (i) { return i.on; }).length;
            if (all.length > 1) h.appendChild(HL.el("span", done === all.length ? "all" : "", done + " of " + all.length + " connected"));
            sec.appendChild(h);
            // When every card in a section waits on the same thing, say it
            // once here rather than eight times on the cards.
            var waiting = list.filter(function (i) { return i.blocked && i.note; });
            var shared = waiting.length > 1 && waiting.every(function (i) { return i.note === waiting[0].note; }) ? waiting[0].note : null;
            sec.appendChild(HL.el("p", "cx-hint", shared || c[2]));
            var grid = HL.el("div", "cx-grid");
            list.forEach(function (i) { grid.appendChild(tile(i, n++, shared)); });
            sec.appendChild(grid);
            body.appendChild(sec);
            shown += list.length;
          });
          if (!shown) {
            body.appendChild(HL.el("div", "cx-empty", term ? "No apps match “" + q.value.trim() + "”."
              : "Nothing connected yet. Pick an app under All to get started."));
          }
          if (hooks) hooks.style.display = term || view === "on" ? "none" : "";
        }
        q.addEventListener("input", draw);
        draw();

        /* ---- raw webhooks (admin only — this is plumbing) ---- */
        function webhooks() {
          var sec = HL.el("section", "cx-sec");
          var h = HL.el("div", "cx-sec-h");
          h.appendChild(HL.el("h3", null, "Your own webhooks"));
          h.appendChild(HL.el("span", null, "Zapier, Make, n8n, your own site"));
          var addC = HL.el("button", "cx-btn ghost", "+ Add");
          addC.type = "button";
          addC.addEventListener("click", function () {
            var bd = HL.el("div");
            var nm = HL.input("Name — e.g. Zapier leads hook");
            var url = HL.input("https://hooks.zapier.com/…");
            var sec2 = HL.input("Signing secret (optional)");
            var note = HL.el("p", null, "Workflows POST the event as JSON. With a secret set, every delivery is signed (X-HarperLinks-Signature, HMAC-SHA256) so the other end can verify it's really you.");
            note.style.cssText = "color:var(--muted);font-size:12.5px;line-height:1.55";
            bd.appendChild(HL.field("Name", nm));
            bd.appendChild(HL.field("Webhook URL", url));
            bd.appendChild(HL.field("Secret", sec2));
            bd.appendChild(note);
            HL.modal("Add connector", bd, function () {
              return HL.post("/api/connectors", { name: nm.value, url: url.value, secret: sec2.value })
                .then(function () { HL.toast("Connector added — hit Test to check it"); refresh(); });
            }, "Add");
          });
          h.appendChild(addC);
          sec.appendChild(h);

          var list = HL.el("div", "cx-list");
          if (!conns.length) list.appendChild(HL.el("div", "cx-li-empty", "No webhooks yet. Add one and it becomes a workflow step: “Send the event to …”"));
          conns.forEach(function (c) {
            var row = HL.el("div", "cx-li");
            var tx = HL.el("div", "t");
            tx.appendChild(HL.el("b", null, c.name));
            var ls = c.lastStatus;
            var stText = !ls ? "never fired yet"
              : ls.ok ? "last delivery worked (HTTP " + ls.code + ") · " + HL.fmtWhen(ls.at)
              : "last delivery FAILED — " + (ls.error || "") + " · " + HL.fmtWhen(ls.at);
            tx.appendChild(HL.el("small", null, c.host + (c.hasSecret ? " · signed" : "") + " · " + stText));
            row.appendChild(tx);
            var tBtn = HL.el("button", "cx-btn ghost", "Test");
            tBtn.addEventListener("click", function () {
              tBtn.disabled = true; tBtn.textContent = "Testing…";
              HL.post("/api/connectors/" + c.id + "/test").then(function (o) {
                HL.toast(o.ok ? "Delivered — HTTP " + o.code : "Failed: " + o.error, !o.ok);
                refresh();
              }).catch(function (e) { HL.toast(e.message, true); refresh(); });
            });
            row.appendChild(tBtn);
            var rBtn = HL.el("button", "cx-btn ghost", "Remove");
            rBtn.addEventListener("click", function () {
              HL.api("/api/connectors/" + c.id, { method: "DELETE" }).then(function () { HL.toast("Connector removed"); refresh(); });
            });
            row.appendChild(rBtn);
            list.appendChild(row);
          });
          sec.appendChild(list);
          return sec;
        }

        return root;
      });
    },
  };

  /* ================= USAGE HISTORY ================= */
  /* Every credit, line by line. Reached by clicking the per-employee split in
     the credit bar — "where did my credits go?" should always have an answer. */
  HL.pages.usage = {
    title: "Credit usage",
    render: function () {
      var EMP = { social: "Sage", sales: "Flynn", receptionist: "Harper",
                  support: "Riley", web: "Indi", manager: "Darcy", system: "Reports" };
      var TYPE_LABEL = {
        plan_grant: "Monthly credits", topup: "Top-up", bonus: "Bonus",
        launch_pack: "Launch Pack", usage: "Used", reserve: "Used",
        refund: "Refunded", expiry: "Expired", adjustment: "Adjustment", rollover: "Rolled over",
      };
      var filters = { type: "", employee: "" };

      return Promise.all([HL.api("/api/credits"), HL.api("/api/credits/history?limit=300")])
        .then(function (res) {
          var c = res[0], root = HL.el("div");

          var stats = HL.el("div", "grid cols-4");
          stats.appendChild(HL.stat("Left", Number(c.balance).toLocaleString("en-AU"),
            "of " + Number(c.allowance).toLocaleString("en-AU") + " this cycle"));
          stats.appendChild(HL.stat("Used", Number(c.used).toLocaleString("en-AU"), c.percentUsed + "% of the allowance"));
          stats.appendChild(HL.stat("Resets", c.resetsAt
            ? new Date(c.resetsAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "—",
            c.plan ? "on " + c.plan.name : ""));
          stats.appendChild(HL.stat("Runs out", c.runOutAt
            ? "~" + new Date(c.runOutAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })
            : "Not yet", c.runOutAt ? "at your current rate" : "nothing to project from"));
          stats.style.marginBottom = "16px";
          root.appendChild(stats);

          var panel = HL.panel("Every credit", "Newest first");
          var body = HL.el("div", "panel-body");
          panel.appendChild(body);

          var bar = HL.el("div", "frow");
          var tSel = HL.select([{ value: "", label: "Everything" }].concat(
            Object.keys(TYPE_LABEL).map(function (k) { return { value: k, label: TYPE_LABEL[k] }; })), "");
          var eSel = HL.select([{ value: "", label: "Everyone" }].concat(
            Object.keys(EMP).map(function (k) { return { value: k, label: EMP[k] }; })), "");
          bar.appendChild(HL.field("Show", tSel));
          bar.appendChild(HL.field("Who", eSel));
          body.appendChild(bar);

          var list = HL.el("div", "rowlist");
          body.appendChild(list);

          function draw(entries) {
            list.innerHTML = "";
            if (!entries.length) {
              list.appendChild(HL.el("div", "lsub", "Nothing here yet."));
              return;
            }
            entries.forEach(function (e) {
              var row = HL.el("div", "lrow");
              var sign = e.delta > 0 ? "credit" : "debit";
              var amt = HL.el("div", "use-amt " + sign,
                (e.delta > 0 ? "+" : "") + Number(e.delta).toLocaleString("en-AU"));
              row.appendChild(amt);
              var main = HL.el("div", "lmain");
              main.appendChild(HL.el("div", "lname", e.note || TYPE_LABEL[e.type] || e.type));
              var meta = [TYPE_LABEL[e.type] || e.type];
              if (e.employee) meta.push(EMP[e.employee] || e.employee);
              meta.push(HL.fmtWhen(e.created_at));
              main.appendChild(HL.el("div", "lsub", meta.join(" · ")));
              row.appendChild(main);
              list.appendChild(row);
            });
          }
          draw(res[1].entries || []);

          function refilter() {
            var q = [];
            if (filters.type) q.push("type=" + filters.type);
            if (filters.employee) q.push("employee=" + filters.employee);
            HL.api("/api/credits/history?limit=300" + (q.length ? "&" + q.join("&") : ""))
              .then(function (o) { draw(o.entries || []); });
          }
          tSel.addEventListener("change", function () { filters.type = tSel.value; refilter(); });
          eSel.addEventListener("change", function () { filters.employee = eSel.value; refilter(); });

          root.appendChild(panel);
          return root;
        });
    },
  };

  /* ================= SETTINGS & KNOWLEDGE ================= */
  HL.pages.settings = {
    title: "Settings",
    render: function () {
      return Promise.all([HL.api("/api/knowledge"), HL.api("/api/budget")]).then(function (res) {
        var kb = res[0], bud = res[1];
        // .set-page: one narrower column with real air between sections —
        // this page is where people read, and it was wall-to-wall boxes.
        var root = HL.el("div", "set-page");


        /* ---- the people, not the robots ----
           My Team left the sidebar: it's a page you visit twice a year, and
           it was sitting at the same weight as Customers. It lives here now,
           one line, where someone goes looking when they need it. */
        var tp = HL.panel("Your people", "Who else can sign in to this account");
        /* ---- business profile ----
           The central record. Sage writes from it, the website quotes it,
           and Appointments will read the timezone off it. It could only be
           written by the website scraper before, so anything that got
           scraped wrong was stuck. */
        var pp = HL.panel("Business Profile", "The details every part of HarperLinks works from");
        pp.dataset.sec = "profile";
        // the first-run setup, again: website, voice, details (public/onboard.js)
        var again = HL.el("button", "btn-link set-again", "Run setup again");
        again.type = "button";
        again.addEventListener("click", function () { HL.guideTo ? HL.guideTo("#/setup") : (location.hash = "#/setup"); });
        var pph = pp.querySelector(".panel-h, .panel-head, header, h3");
        (pph || pp).appendChild(again);
        var ppb = HL.el("div", "panel-body");
        var pfGrid = HL.el("div", "set-grid");
        var PF = [];
        var DESC = {
          name: "Shown on your website, posts and every message your team sends.",
          businessType: "Helps your team write like someone in your trade.",
          email: "Where customers can reach you. Quoted on your website.",
          phone: "Quoted on your website and in replies.",
          address: "Your shop or office, if customers visit.",
          location: "Where you work — used for local posts and search.",
          tagline: "One short line about what makes you different.",
          services: "Separate with commas. Your team only offers what's here.",
          timezone: "Opening hours, bookings and reminders all use this.",
          audience: "Who your customers really are, in a sentence or two.",
          tone: "How your team should sound when writing as you.",
        };
        function pfRow(key, label, el) {
          var r = HL.el("div", "sf-row" + (el.tagName === "TEXTAREA" ? " tall" : ""));
          var l = HL.el("div", "sf-l");
          var t = HL.el("div", "sf-t");
          t.appendChild(HL.el("label", null, label));
          var badge = HL.el("span", "sf-badge", "Changed");
          t.appendChild(badge);
          l.appendChild(t);
          if (DESC[key]) l.appendChild(HL.el("p", null, DESC[key]));
          r.appendChild(l);
          var c = HL.el("div", "sf-c");
          c.appendChild(el);
          r.appendChild(c);
          pfGrid.appendChild(r);
          return badge;
        }
        function pfField(key, label, hint, kind, list) {
          var el = kind === "area" ? document.createElement("textarea") : document.createElement("input");
          if (kind === "area") el.rows = 3;
          if (kind === "email") el.type = "email";
          if (kind === "tel") el.type = "tel";
          el.className = "input";
          if (hint) el.placeholder = hint;
          var badge = pfRow(key, label, el);
          PF.push({ key: key, el: el, list: !!list, badge: badge });
          return el;
        }
        pfGrid.className = "sf-card";

        pfField("name", "Business name", "Rosie's Florist");
        pfField("businessType", "Industry", "Florist");
        pfField("email", "Business email", "hello@yourbusiness.com.au", "email");
        pfField("phone", "Business phone", "08 9000 0000", "tel");
        pfField("address", "Street address", "12 Example St, Perth WA 6000");
        pfField("location", "Area you serve", "Perth metro");
        pfField("tagline", "Tagline", "Flowers that say it properly");
        pfField("services", "Products and services", "bouquets, weddings, delivery", "text", true);

        var TZ = ["Australia/Perth", "Australia/Adelaide", "Australia/Darwin", "Australia/Brisbane",
          "Australia/Sydney", "Australia/Melbourne", "Australia/Hobart", "Pacific/Auckland",
          "Europe/London", "America/New_York", "America/Los_Angeles", "UTC"];
        var guess = "";
        try { guess = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* older browser */ }
        if (guess && TZ.indexOf(guess) < 0) TZ.unshift(guess);
        var tzSel = HL.select(TZ.map(function (z) { return { value: z, label: z.replace(/_/g, " ") }; }), guess);
        tzSel.className = "select";
        PF.push({ key: "timezone", el: tzSel, badge: pfRow("timezone", "Timezone", tzSel) });

        pfField("audience", "Who you sell to", "who your customers actually are", "area");
        pfField("tone", "How you sound", "warm, plain-spoken, never salesy", "area");
        ppb.appendChild(pfGrid);

        /* sticky save bar: sits at the foot of the card, sticks to the
           bottom of the screen while there's something unsaved */
        var pfBar = HL.el("div", "sf-bar");
        var pfDirty = HL.el("span", "sf-bar-t", "All changes saved");
        var pfCancel = HL.el("button", "btn ghost", "Cancel");
        var pfSave = HL.el("button", "btn", "Save changes");
        var orig = {};
        function pfMarkDirty() {
          var n = 0;
          PF.forEach(function (f) {
            var ch = (f.el.value || "") !== (orig[f.key] || "");
            f.badge.classList.toggle("on", ch);
            if (ch) n++;
          });
          pfBar.classList.toggle("dirty", n > 0);
          if (n) HL.unsaved.set("profile", { el: pfBar, count: n,
            save: function () { pfSave.click(); },
            cancel: function () { pfCancel.click(); } });
          else HL.unsaved.clear("profile");
          pfDirty.textContent = n ? n + " unsaved change" + (n > 1 ? "s" : "") + " in Business profile" : "All changes saved";
          pfCancel.disabled = pfSave.disabled = !n;
        }
        pfCancel.addEventListener("click", function () {
          PF.forEach(function (f) { f.el.value = orig[f.key] || ""; });
          pfMarkDirty();
        });
        pfSave.addEventListener("click", function () {
          var b = {};
          PF.forEach(function (f) {
            var v = f.el.value;
            b[f.key] = f.list ? v.split(",").map(function (x) { return x.trim(); }).filter(Boolean) : v.trim();
          });
          if (!b.name) return HL.toast("A business name is needed", true);
          pfSave.disabled = true; pfSave.textContent = "Saving…";
          HL.post("/api/profile", b, "PUT").then(function () {
            PF.forEach(function (f) { orig[f.key] = f.el.value; });
            HL.toast("Business profile saved");
          }).catch(function (e) { HL.toast(e.message || "Couldn't save", true); })
            .then(function () { pfSave.textContent = "Save changes"; pfMarkDirty(); });
        });
        pfBar.appendChild(pfDirty);
        pfBar.appendChild(pfCancel);
        pfBar.appendChild(pfSave);
        ppb.appendChild(pfBar);
        pp.appendChild(ppb);
        root.appendChild(pp);

        HL.api("/api/profile").then(function (p) {
          PF.forEach(function (f) {
            var v = p[f.key];
            if (v == null || v === "") return;
            f.el.value = Array.isArray(v) ? v.join(", ") : v;
          });
          PF.forEach(function (f) { orig[f.key] = f.el.value; f.el.addEventListener("input", pfMarkDirty); f.el.addEventListener("change", pfMarkDirty); });
          pfMarkDirty();
        }).catch(function () {});

        tp.dataset.sec = "people";
        var tb = HL.el("div", "panel-body");
        var tgo = HL.el("button", "btn ghost sm", "Manage my team");
        tgo.addEventListener("click", function () { if (HL.openTeamBox) HL.openTeamBox(); else location.hash = "#/team"; });
        tb.appendChild(tgo);
        tp.appendChild(tb);
        root.appendChild(tp);

        /* ---- appearance: the font choice lives here (settings-art.js adds it) ---- */
        var ap = HL.panel("Appearance", "How text looks on this device");
        ap.dataset.sec = "appearance";
        var apb = HL.el("div", "panel-body");
        ap.appendChild(apb);
        root.appendChild(ap);

        /* ---- brand profile: the voice Sage writes in (moved off the Social page) ---- */
        var bp = HL.panel("Brand Profile", "The voice, audience and words Sage uses for your posts");
        bp.dataset.sec = "brand";
        var bpb = HL.el("div", "panel-body");
        var bpf = HL.el("div", "field");
        bpf.appendChild(HL.el("label", null, "Brand profile"));
        var bpa = HL.el("button", "btn ghost", "Edit brand profile");
        bpa.type = "button";
        bpa.addEventListener("click", function () { if (HL.openBrandBox) HL.openBrandBox(); else location.hash = "#/social?tab=brand"; });
        bpf.appendChild(bpa);
        bpf.appendChild(HL.el("div", "fine", "Tone, audience, services and hashtags. Every post Sage makes follows it."));
        bpb.appendChild(bpf);
        bp.appendChild(bpb);
        root.appendChild(bp);

        /* ---- what this business calls things ----
           One choice that renames the board, the sidebar and the prompts, so
           a builder sees Jobs and Quoted where a salon sees Bookings and
           Consultation. Stored statuses don't move, so changing your mind
           costs nothing. */
        var np = HL.panel("Your trade", "What we should call things across the dashboard");
        np.dataset.sec = "trade";
        var nb = HL.el("div", "panel-body");
        HL.api("/api/niches").then(function (opts) {
          var sel = HL.select(opts.map(function (o) { return o.id; }), HL.niche.id);
          // show the human label, not the id
          [].forEach.call(sel.options, function (op) {
            var o = opts.filter(function (x) { return x.id === op.value; })[0];
            if (o) op.textContent = o.label + (o.hint ? " — " + o.hint : "");
          });
          var hint = HL.el("div", "lsub");
          hint.style.marginTop = "8px";
          hint.textContent = "Right now: " + HL.niche.words.customers + " · " +
            HL.niche.words.appointments + " · stages like \u201c" + HL.stageLabel("proposal") + "\u201d";
          sel.addEventListener("change", function () {
            sel.disabled = true;
            HL.post("/api/niche", { niche: sel.value }).then(function (o) {
              HL.niche = o.niche;
              HL.toast("Renamed for " + o.niche.label);
              location.reload();   // the sidebar is built once, at boot
            }).catch(function (e) { HL.toast(e.message, true); sel.disabled = false; });
          });
          nb.appendChild(HL.field("Business type", sel));
          nb.appendChild(hint);
        });
        np.appendChild(nb);
        root.appendChild(np);

        /* ---- email: owned by Connections now ----
           This page carried a full SMTP form — host, username, app password,
           test button, send log. Connections grew Email (Resend) and Email
           (SMTP) cards doing the same job, and two places to set one thing is
           how a setting ends up half-configured in both. One line here, and
           the page that owns it keeps it. */
        if (HL.user && HL.user.role === "admin") {
          var ep = HL.panel("Email", "Password resets, customer welcomes and your daily handovers");
          ep.dataset.sec = "hq-email";
          var eb = HL.el("div", "panel-body");
          var est = HL.el("p", "set-note");
          eb.appendChild(est);
          HL.api("/api/settings/email").then(function (cfg) {
            est.textContent = cfg.configured
              ? "Sending" + (cfg.user ? " as " + cfg.user : "") + "."
              : "Not sending yet — nothing you send would reach anyone.";
            est.className = "set-note" + (cfg.configured ? " ok" : " warn");
          }).catch(function () { est.textContent = "Couldn't check email just now."; });
          var ego = HL.el("button", "btn ghost sm", "Set up email");
          ego.addEventListener("click", function () { HL.guideTo ? HL.guideTo("#/integrations", "Email") : (location.hash = "#/integrations"); });
          eb.appendChild(ego);
          ep.appendChild(eb);
          root.appendChild(ep);
        }

        /* ---- spend cap (HQ bookkeeping — customers pay a flat plan) ---- */
        if (HL.user && HL.user.role === "admin") {
        var bp = HL.panel("AI spend cap", bud.month);
        bp.dataset.sec = "hq-spend";
        var bb = HL.el("div", "panel-body");
        var bar = HL.el("div", "spend-bar");
        var fill = HL.el("i");
        fill.style.width = Math.min(100, bud.percent) + "%";
        if (bud.percent >= 100) fill.classList.add("full");
        else if (bud.percent >= 80) fill.classList.add("warn");
        bar.appendChild(fill);
        var line = HL.el("div", "spend-line");
        line.innerHTML = "<strong>A$" + bud.spent.toFixed(2) + "</strong> of A$" + bud.cap +
          " used this month · <span>A$" + bud.remaining.toFixed(2) + " left</span>";
        bb.appendChild(line);
        bb.appendChild(bar);
        if (bud.exhausted) {
          bb.appendChild(HL.el("div", "spend-note", "Cap reached — paid AI work is paused until you raise it or the month rolls over."));
        }
        var row = HL.el("div", "frow");
        row.style.marginTop = "14px";
        var capIn = HL.input("Monthly cap in AUD", String(bud.cap));
        capIn.type = "number"; capIn.min = "0"; capIn.step = "5";
        row.appendChild(HL.field("Monthly cap (A$)", capIn));
        var saveCap = HL.el("button", "btn", "Save cap");
        saveCap.style.alignSelf = "flex-end";
        saveCap.addEventListener("click", function () {
          HL.post("/api/budget", { monthlyCapAUD: Number(capIn.value) }, "PUT")
            .then(function () { HL.toast("Spend cap updated"); HL.navigate(); })
            .catch(function (e) { HL.toast(e.message, true); });
        });
        var wrapBtn = HL.el("div", "field");
        wrapBtn.appendChild(HL.el("label", null, " "));
        wrapBtn.appendChild(saveCap);
        row.appendChild(wrapBtn);
        bb.appendChild(row);
        bb.appendChild(HL.el("div", "spend-note",
          "The AI spends freely under this ceiling and stops dead when it's hit. Rough costs: chat ~1c a turn, image ~6c, video ~5c per second."));
        bp.appendChild(bb);
        root.appendChild(bp);
        }

        var panel = HL.panel("What your AI knows about your business",
          kb.updatedAt ? "Your team answers customers only from this. Updated " + HL.fmtWhen(kb.updatedAt)
                       : "Your team answers customers only from this \u2014 and it\u2019s empty.");
        panel.dataset.sec = "knowledge";
        var body = HL.el("div", "panel-body");

        /* ---- the shortcut, first ----
           Eight empty boxes is homework, and the product's whole promise is
           that it reads your website instead. Offer that before the form. */
        var quick = HL.el("div", "kb-quick");
        quick.appendChild(HL.el("div", "kb-quick-t", "Let your team read your website"));
        quick.appendChild(HL.el("div", "kb-quick-b",
          "They'll fill most of this in from it \u2014 services, hours, the way you talk. You fix anything they got wrong."));
        var qrow = HL.el("div", "kb-quick-row");
        var qurl = HL.input("yourbusiness.com.au", kb.sourceUrl || "");
        var qgo = HL.el("button", "btn", "Read my website");
        qgo.addEventListener("click", function () {
          var v = qurl.value.trim();
          if (!v) return HL.toast("Pop your web address in first", true);
          if (!/^https?:\/\//i.test(v)) v = "https://" + v;
          qgo.disabled = true; qgo.textContent = "Reading\u2026";
          HL.post("/api/ingest", { url: v })
            .then(function () { return HL.scanWatch(v, { onDone: function () { HL.navigate(); } }); })
            .catch(function (e) { HL.toast(e.message, true); })
            .then(function () { qgo.disabled = false; qgo.textContent = "Read my website"; });
        });
        qrow.appendChild(qurl); qrow.appendChild(qgo);
        quick.appendChild(qrow);
        body.appendChild(quick);

        body.appendChild(HL.el("div", "kb-or", "or fill it in yourself"));

        /* Every example below used to be plumbing, for everyone. A reiki
           practitioner was asked for a blocked drain callout and her lead
           plumber's name, which is the one thing src/niches.js exists to
           stop. The examples now come from the trade they picked. */
        var egService = HL.eg("service", ["Your most-asked-about service", "$120"]);
        var egHours = HL.eg("hours", ["Mon\u2013Fri", "9am \u2013 5pm"]);
        var egFaq = HL.eg("faq", ["Do you offer a free quote?", "Yes \u2014 the first chat is always free."]);
        var egStaff = HL.eg("staff", ["Sam", "Owner"]);

        var desc = document.createElement("textarea");
        desc.className = "textarea"; desc.value = kb.description || "";
        desc.placeholder = HL.eg("description",
          "We're a family business in Perth. What we do, who we do it for, and what we're known for\u2026");
        body.appendChild(HL.field("What the business does", desc));

        // Two boxes per line beats a syntax. Same data, same payload.
        var services = HL.rowsField({
          label: "What you sell",
          hint: "The things customers ask the price of.",
          aPlaceholder: egService[0], bPlaceholder: egService[1],
          addLabel: "Add a service",
          rows: (kb.services || []).map(function (x) { return [x.name, x.price || ""]; }),
        });
        body.appendChild(services);

        var hours = HL.rowsField({
          label: "When you're open",
          aPlaceholder: egHours[0], bPlaceholder: egHours[1],
          addLabel: "Add hours",
          rows: Object.entries(kb.hours || {}).map(function (e) { return [e[0], e[1]]; }),
        });
        body.appendChild(hours);

        var faqs = HL.rowsField({
          label: "Questions you get asked a lot",
          hint: "Your team answers these word for word.",
          aPlaceholder: egFaq[0], bPlaceholder: egFaq[1],
          addLabel: "Add a question",
          rows: (kb.faqs || []).map(function (f) { return [f.q, f.a]; }),
        });
        body.appendChild(faqs);

        var staff = HL.rowsField({
          label: "Who works with you",
          aPlaceholder: egStaff[0], bPlaceholder: egStaff[1],
          addLabel: "Add someone",
          rows: (kb.staff || []).map(function (x) { return [x.name, x.role || ""]; }),
        });
        body.appendChild(staff);

        var r = HL.el("div", "frow");
        var locations = HL.input(HL.eg("locations", "Perth and the surrounding suburbs"), kb.locations || "");
        var voice = HL.input(HL.eg("voice", "friendly, straightforward, no jargon"), kb.brandVoice || "");
        r.appendChild(HL.field("Where you work", locations));
        r.appendChild(HL.field("How you talk", voice));
        body.appendChild(r);

        var policies = document.createElement("textarea");
        policies.className = "textarea"; policies.value = kb.policies || "";
        policies.placeholder = "Cancellations, refunds, guarantees\u2026";
        body.appendChild(HL.field("Anything else they should know", policies));

        var save = HL.el("button", "btn", "Save");
        save.addEventListener("click", function () {
          var payload = {
            description: desc.value.trim(),
            services: services.rows().map(function (p) { return { name: p[0], price: p[1] }; })
              .filter(function (x) { return x.name; }),
            hours: Object.fromEntries(hours.rows().filter(function (p) { return p[0] && p[1]; })),
            faqs: faqs.rows().filter(function (p) { return p[0] && p[1]; })
              .map(function (p) { return { q: p[0], a: p[1] }; }),
            policies: policies.value.trim(),
            locations: locations.value.trim(),
            brandVoice: voice.value.trim(),
            staff: staff.rows().map(function (p) { return { name: p[0], role: p[1] }; })
              .filter(function (x) { return x.name; }),
          };
          save.disabled = true;
          HL.post("/api/knowledge", payload, "PUT")
            .then(function () { HL.toast("Saved \u2014 your AI team knows it now"); })
            .catch(function (e) { HL.toast(e.message, true); })
            .then(function () { save.disabled = false; });
        });
        body.appendChild(save);
        panel.appendChild(body);
        panel.style.marginBottom = "16px";
        root.appendChild(panel);

        /* ---- what the AI remembers ----
           The knowledge base above is the form. This is everything the team
           has picked up from talking to you. Shown in full and deletable,
           because a memory you can't see is a memory you can't correct. */
        var mp = HL.panel("Teach your AI", "Tell your team about you and your business. Every teammate reads this before every job. Things you've told your team in chat — they carry across every conversation");
        mp.dataset.sec = "memory";
        var mb = HL.el("div", "panel-body");
        mp.appendChild(mb);
        root.appendChild(mp);

        function drawMemory() { if (HL.drawTeach) HL.drawTeach(mb); }
        drawMemory();

        /* ---- put it in the order a person needs it ----
           Written order had the knowledge base — the thing the whole product
           answers from — sitting fifth, under a link to a page you visit
           twice a year. HQ plumbing goes to the bottom behind its own
           heading, so a customer's settings aren't mixed with ours. */
        /* ---- the settings architecture ----
           Every panel above tags itself with data-sec. Rather than stacking
           them in one long column, they're sorted into groups behind a left
           nav. The panels themselves are untouched — this moves existing
           nodes, it doesn't rebuild them, so nothing that worked stops
           working.

           Appearance holds the dark / light switch. */
        var GROUPS = [
          { label: "General", items: [
            { sec: "profile", label: "Business Profile" },
            { sec: "knowledge", label: "Business Knowledge" },
            { sec: "trade", label: "Business Type" },
            { sec: "appearance", label: "Appearance" },
            { sec: "brand", label: "Brand Profile" },
          ] },
          { label: "AI", items: [
            { sec: "memory", label: "Teach your AI" },
          ] },
          { label: "Business", items: [
            { sec: "people", label: "Team" },
          ] },
          { label: "HarperLinks HQ", hq: true, items: [
            { sec: "hq-email", label: "Email" },
            { sec: "hq-spend", label: "AI Spend" },
          ] },
        ];

        var byTag = {};
        [].slice.call(root.children).forEach(function (el) {
          if (el.dataset && el.dataset.sec) { byTag[el.dataset.sec] = el; el.remove(); }
        });

        var shell = HL.el("div", "set-shell sf-tabs");
        var nav = HL.el("nav", "set-nav");
        var body = HL.el("div", "set-body");
        shell.appendChild(nav);
        shell.appendChild(body);

        // deep-linkable: #/settings?s=knowledge
        function wanted() {
          var m = (location.hash.split("?")[1] || "").match(/s=([a-z-]+)/);
          return m ? m[1] : null;
        }

        var available = [];
        GROUPS.forEach(function (g) {
          var mine = g.items.filter(function (i) { return byTag[i.sec] && (!HL.canSeeSection || HL.canSeeSection(i.sec)); });
          if (!mine.length) return;
          nav.appendChild(HL.el("div", "set-nav-h" + (g.hq ? " hq" : ""), g.label));
          mine.forEach(function (i) {
            available.push(i.sec);
            var b = HL.el("button", "set-nav-i", i.label);
            b.type = "button";
            b.dataset.sec = i.sec;
            b.addEventListener("click", function () { open(i.sec); });
            nav.appendChild(b);
          });
        });

        function open(sec) {
          if (available.indexOf(sec) < 0) sec = available[0];
          [].slice.call(nav.querySelectorAll(".set-nav-i")).forEach(function (b) {
            b.classList.toggle("on", b.dataset.sec === sec);
          });
          body.innerHTML = "";
          var pane = HL.el("div", "set-pane");
          pane.appendChild(byTag[sec]);
          if (sec !== "profile") sfRowify(byTag[sec]);
          body.appendChild(pane);

          /* replaceState, NOT location.hash — and this is the whole bug
             Stone was describing.

             Setting the hash fires `hashchange`, and HL.navigate listens on
             that and re-renders the WHOLE page: it strips the query, sees
             "settings", and rebuilds the entire thing from the API. So every
             click on a tab tore the page down and built it again, which is
             why the layout moved, the scroll jumped and the nav flickered.
             The local `suppress` flag only ever guarded THIS file's
             listener; it could do nothing about the router's.

             replaceState updates the address bar without firing the event,
             so the deep link still works and a refresh still lands on the
             right section — the page just stops rebuilding itself. */
          var want = "#/settings" + (sec === available[0] ? "" : "?s=" + sec);
          if (location.hash !== want) {
            try { history.replaceState(null, "", want); }
            catch (e) { /* file:// and the like — the URL simply won't update */ }
          }
          if (body.closest && body.closest(".sp-body")) body.scrollTop = 0; else if (body.scrollIntoView && window.innerWidth < 900) body.scrollIntoView({ block: "start" });
        }
        /* Back and forward still work: a real history move fires hashchange,
           and because we never fire it ourselves there is nothing to filter
           out any more. */
        window.addEventListener("hashchange", function onH() {
          if (!root.isConnected) return;   // parked by the router; it may come back, so keep listening
          var w = wanted();
          if (w && available.indexOf(w) >= 0) open(w);
        });

        root.appendChild(shell);
        open(wanted() || available[0]);

        return root;
      });
    },
  };

  /* ================= TEAM ================= */
  HL.pages.team = {
    title: "My Team",
    render: function () {
      return HL.api("/api/team").then(function (team) {
        var root = HL.el("div");
        root.appendChild(HL.setupNote("<b>A list of who works with you.</b> Staff don’t get their own login yet."));
        var bar = HL.el("div");
        bar.style.cssText = "display:flex;justify-content:flex-end;margin-bottom:12px";
        var add = HL.el("button", "btn", "+ Add team member");
        add.addEventListener("click", function () {
          var body = HL.el("div");
          var name = HL.input("Full name");
          var email = HL.input("Email");
          var role = HL.select([
            { value: "owner", label: "Owner — everything" },
            { value: "manager", label: "Manager — everything except billing" },
            { value: "member", label: "Member — day-to-day tools" },
          ], "member");
          body.appendChild(HL.field("Name", name));
          body.appendChild(HL.field("Email", email));
          body.appendChild(HL.field("Role", role));
          HL.modal("Add team member", body, function () {
            return HL.post("/api/team", { name: name.value, email: email.value, role: role.value })
              .then(function () { HL.toast("Added"); HL.navigate(); });
          });
        });
        bar.appendChild(add);
        root.appendChild(bar);

        var panel = HL.panel("Roster", team.length + " member" + (team.length === 1 ? "" : "s"));
        if (!team.length) {
          panel.appendChild(HL.blank({
            icon: HL.ICON_TEAM,
            title: "Just you so far",
            body: "Keep a note of the people who work with you and what they do.",
            action: "+ Add someone",
            onAction: function () { add.click(); },
          }));
        } else {
          var tbl = document.createElement("table");
          tbl.className = "tbl";
          tbl.innerHTML = "<thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>";
          var tb = document.createElement("tbody");
          team.forEach(function (m) {
            var tr = document.createElement("tr");
            tr.innerHTML = "<td><b>" + HL.esc(m.name) + "</b></td><td>" + HL.esc(m.email || "—") + "</td><td><span class='pill-st blue'>" + HL.esc(m.role) + "</span></td><td></td>";
            var del = HL.el("button", "btn danger sm", "Remove");
            del.addEventListener("click", function () {
              HL.api("/api/team/" + m.id, { method: "DELETE" }).then(HL.navigate);
            });
            tr.lastChild.appendChild(del);
            tb.appendChild(tr);
          });
          tbl.appendChild(tb);
          panel.appendChild(tbl);
        }
        root.appendChild(panel);
        return root;
      });
    },
  };



  /* The throwable character on the customer's website: AI-picked, owner-editable,
     previewed live in a mini page running the real widget. */
  HL.lookCard = function (acct) { return lookCard(acct); };
  function lookCard(acct) {
    var card = HL.el("div", "ibx-look");
    var prev = HL.el("div", "ibx-lp");
    var fr = document.createElement("iframe");
    fr.src = "/chat-preview/" + acct;
    fr.title = "Preview";
    prev.appendChild(fr);
    prev.appendChild(HL.el("small", null, "Try it — drag it, throw it, tap it"));
    card.appendChild(prev);
    var form = HL.el("div", "ibx-lf");
    form.appendChild(HL.el("h3", null, "Your website character"));
    form.appendChild(HL.el("p", null, "Picked by your AI to suit your business. Change anything you like."));
    var cur = null, saved = null;
    var charId = "robot";
    var picks = HL.el("div", "ibx-picks");
    var customSvg = null;
    function drawPicks() {
      picks.innerHTML = "";
      if (customSvg) {
        var cb = HL.el("button", "mine" + (charId === "custom" ? " on" : "")); cb.type = "button";
        cb.title = "Your own";
        cb.innerHTML = customSvg.replace(/^<svg\b/, '<svg class="ibx-pc"');
        cb.addEventListener("click", function () { charId = "custom"; drawPicks(); change(); });
        picks.appendChild(cb);
      }
      HLChars.ids.forEach(function (id) {
        var b = HL.el("button", id === charId ? "on" : null); b.type = "button";
        b.title = HLChars.label(id);
        // Each one in its own colour, like the bot shop. The one you've
        // picked wears your chosen colour, so you see what goes on the site.
        var own = HLChars.natural ? HLChars.natural(id) : (col.value || "#3E7BEA");
        b.innerHTML = HLChars.svg(id, id === charId ? (col.value || own) : own, "ibx-pc");
        b.addEventListener("click", function () {
          if (id !== charId && HLChars.natural) col.value = HLChars.natural(id);
          charId = id; drawPicks(); change();
        });
        picks.appendChild(b);
      });
    }
    var nm = HL.el("input"); nm.maxLength = 24;
    var col = HL.el("input"); col.type = "color";
    var gr = HL.el("input"); gr.maxLength = 200;
    function row(label, el, extra) {
      var r = HL.el("label", "ibx-lr");
      r.appendChild(HL.el("span", null, label));
      var c = HL.el("div", "ibx-lc"); c.appendChild(el); if (extra) c.appendChild(extra);
      r.appendChild(c);
      form.appendChild(r);
    }
    row("Character", picks);
    row("Name", nm);
    row("Colour", col);
    row("Greeting", gr);
    /* make your own: a prompt, a picture, or code -> the AI draws a character */
    var gen = HL.el("div", "ibx-gen");
    gen.appendChild(HL.el("b", null, "Make your own"));
    gen.appendChild(HL.el("span", null, "Describe it, add a photo or logo, or paste code — the AI draws a character from it."));
    var gp = HL.el("textarea"); gp.rows = 2; gp.maxLength = 600;
    gp.placeholder = "e.g. a little orange spanner with a hard hat, or “our dog Biscuit” with a photo";
    gen.appendChild(gp);
    var gcode = HL.el("textarea", "ibx-gcode"); gcode.rows = 3; gcode.placeholder = "Paste SVG or code here (optional)"; gcode.hidden = true;
    gen.appendChild(gcode);
    var gbar = HL.el("div", "ibx-gbar");
    var file = HL.el("input"); file.type = "file"; file.accept = "image/png,image/jpeg,image/webp,image/gif"; file.hidden = true;
    var pic = HL.el("button", "btn ghost sm", "Add a picture"); pic.type = "button";
    var picImg = null;
    pic.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0]; if (!f) return;
      // shrink in the browser so it fits the upload limit and costs less
      var im = new Image(), rd = new FileReader();
      rd.onload = function () { im.src = rd.result; };
      im.onload = function () {
        var k = Math.min(1, 640 / Math.max(im.width, im.height)), cv = document.createElement("canvas");
        cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
        picImg = { type: "image/png", data: cv.toDataURL("image/png").split(",")[1] };
        if (picImg.data.length > 800000) picImg = { type: "image/jpeg", data: cv.toDataURL("image/jpeg", 0.85).split(",")[1] };
        pic.textContent = "Picture added ✓";
        thumb.src = cv.toDataURL(); thumb.hidden = false;
      };
      rd.readAsDataURL(f);
    });
    var thumb = HL.el("img", "ibx-thumb"); thumb.hidden = true;
    var codeBtn = HL.el("button", "btn ghost sm", "Paste code"); codeBtn.type = "button";
    codeBtn.addEventListener("click", function () { gcode.hidden = !gcode.hidden; if (!gcode.hidden) gcode.focus(); });
    var go = HL.el("button", "btn sm ibx-go", "Generate"); go.type = "button";
    go.addEventListener("click", function () {
      if (!gp.value.trim() && !picImg && !gcode.value.trim()) { HL.toast("Describe it, add a picture, or paste code first", true); return; }
      go.disabled = true; go.textContent = "Drawing…";
      HL.post("/api/chat-look/generate", { prompt: gp.value, image: picImg, code: gcode.value })
        .then(function (l) {
          customSvg = l.svg; charId = "custom";
          nm.value = l.name; col.value = l.color; gr.value = l.greeting;
          drawPicks(); change();
          HL.toast("Here's " + l.name + " — try them in the preview, then save");
        })
        .catch(function (e) { HL.toast(e.message || "Couldn't draw that one", true); })
        .then(function () { go.disabled = false; go.textContent = "Generate"; });
    });
    gbar.appendChild(file); gbar.appendChild(pic); gbar.appendChild(thumb); gbar.appendChild(codeBtn); gbar.appendChild(go);
    gen.appendChild(gbar);
    form.appendChild(gen);

    var ai = HL.el("button", "btn ghost sm", "Let the AI redesign it");
    ai.type = "button";
    ai.addEventListener("click", function () {
      ai.disabled = true; ai.textContent = "Designing…";
      HL.post("/api/chat-look/ai", {}).then(function (l) { saved = l; fill(l); HL.unsaved.clear("look"); HL.toast("New character: " + l.name + " the " + HLChars.label(l.character).toLowerCase()); })
        .catch(function (e) { HL.toast(e.message, true); })
        .then(function () { ai.disabled = false; ai.textContent = "Let the AI redesign it"; });
    });
    form.appendChild(ai);
    card.appendChild(form);
    function val() { return { character: charId, svg: customSvg || undefined, name: nm.value.trim() || "Riley", color: col.value, greeting: gr.value.trim() }; }
    function push() { try { fr.contentWindow.postMessage({ hlrLook: val() }, location.origin); } catch (e) {} }
    function fill(l) { charId = l.character || "robot"; customSvg = l.svg || customSvg; nm.value = l.name; col.value = l.color; gr.value = l.greeting; drawPicks(); push(); }
    function change() {
      push();
      var v = val(), dirty = !saved || ["character","name","color","greeting","svg"].some(function (k) { return (v[k] || "") !== (saved[k] || ""); });
      if (dirty) HL.unsaved.set("look", { el: card, save: function (opts) {
        return HL.post("/api/chat-look", val(), "PUT").then(function (l) { saved = l; HL.unsaved.clear("look"); if (!(opts && opts.quiet)) HL.toast("Saved — it's live on your website"); });
      }, cancel: function () { fill(saved); HL.unsaved.clear("look"); } });
      else HL.unsaved.clear("look");
    }
    [nm, gr].forEach(function (el) { el.addEventListener("input", change); });
    col.addEventListener("input", function () { drawPicks(); change(); });
    HL.api("/api/chat-look").then(function (l) { saved = l; fill(l); });
    fr.addEventListener("load", push);
    return card;
  }
  /* Riley's Inbox: every chat from the bubble on the customer's website.
     Riley answers on her own; the ones she can't answer, and every visitor
     who leaves their details, are flagged "Needs you". */
  HL.pages.inbox = {
    title: "Chat bubble",
    render: function () {
      var root = HL.el("div", "ibx");
      root.dataset.who = "support";
      var sel = null;
      return HL.api("/api/webchats").then(function (r) {
        var items = r.items || [];
        var acct = r.account;
        var snippet = '<script src="' + location.origin + '/widget.js" data-account="' + acct + '" defer></script>';

        var head = HL.el("div", "ibx-head");
        var ht = HL.el("div");
        var h2 = ht.appendChild(HL.el("h2", null, "Riley answers your website chat"));
        HL.api("/api/chat-look").then(function (l) { if (l && l.name) h2.textContent = l.name + " answers your website chat"; }).catch(function () {});
        var need = items.filter(function (c) { return c.needsYou; }).length;
        var headP = ht.appendChild(HL.el("p", null, items.length
          ? items.length + " conversation" + (items.length === 1 ? "" : "s") + (need ? " · " + need + " need" + (need === 1 ? "s" : "") + " you" : " · all handled")
          : "The chat bubble is on your website. Conversations show up here."));
        head.appendChild(ht);
        var hb = HL.el("div", "ibx-hb");
        var view = HL.el("a", "btn ghost sm", "See it on your site");
        view.href = "/site/" + acct; view.target = "_blank"; view.rel = "noopener";
        var copy = HL.el("button", "btn ghost sm", "Copy code for another website");
        copy.type = "button";
        copy.addEventListener("click", function () {
          (navigator.clipboard ? navigator.clipboard.writeText(snippet) : Promise.reject()).then(function () {
            HL.toast("Copied — paste it just before </body> on your site");
          }).catch(function () { prompt("Copy this code:", snippet); });
        });
        hb.appendChild(view); hb.appendChild(copy);
        head.appendChild(hb);
        root.appendChild(head);
        // The chat bot picker moved to the Website order (Dec 12); point there.
        var mv = HL.el("p", "ibx-moved");
        mv.innerHTML = 'Your chat bot’s look, name and greeting are chosen when you order your website. <a href="#/website">Open Website</a>';
        root.appendChild(mv);

        if (!items.length) {
          var es = HL.el("div", "ibx-empty");
          es.innerHTML = '<div class="ibx-empty-b"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg></div>' +
            "<b>No chats yet</b><span>When a visitor messages your website, your chat bot replies straight away and the conversation lands here.</span>";
          root.appendChild(es);
        } else {
          var TOP = { booking: "Booking", quote: "Quote", complaint: "Complaint", question: "Question" };
          var filter = "all";
          items.sort(function (a, b) { return (b.needsYou - a.needsYou) || (a.updatedAt < b.updatedAt ? 1 : -1); });
          var chips = HL.el("div", "ibx-chips");
          root.appendChild(chips);
          function drawChips() {
            chips.innerHTML = "";
            [["all", "All"], ["needs", "Needs you"], ["booking", "Bookings"], ["quote", "Quotes"], ["question", "Questions"], ["complaint", "Complaints"]].forEach(function (f) {
              var n = items.filter(function (c) { return f[0] === "all" || (f[0] === "needs" ? c.needsYou : c.topic === f[0]); }).length;
              if (!n && f[0] !== "all" && f[0] !== filter) return;
              var b = HL.el("button", "ibx-chip" + (filter === f[0] ? " on" : "") + " t-" + f[0]);
              b.type = "button";
              b.innerHTML = HL.esc(f[1]) + " <span>" + n + "</span>";
              b.addEventListener("click", function () { filter = f[0]; drawChips(); drawList(); });
              chips.appendChild(b);
            });
          }
          var wrap = HL.el("div", "ibx-wrap");
          var listEl = HL.el("div", "ibx-list");
          var thread = HL.el("div", "ibx-thread");
          wrap.appendChild(listEl); wrap.appendChild(thread);
          root.appendChild(wrap);

          function when(iso) {
            var d = new Date(iso), now = new Date();
            if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            return d.toLocaleDateString([], { day: "numeric", month: "short" });
          }
          function nameOf(c) { return (c.contact && c.contact.name) || "Website visitor"; }
          function drawList() {
            var n = items.filter(function (c) { return c.needsYou; }).length;
            headP.textContent = items.length + " conversation" + (items.length === 1 ? "" : "s") + (n ? " · " + n + " need" + (n === 1 ? "s" : "") + " you" : " · all handled");
            listEl.innerHTML = "";
            drawChips();
            var shown = items.filter(function (c) { return filter === "all" || (filter === "needs" ? c.needsYou : c.topic === filter); });
            if (!shown.length) listEl.appendChild(HL.el("div", "ibx-none", "Nothing here"));
            shown.forEach(function (c) {
              var row = HL.el("button", "ibx-row" + (sel === c.id ? " on" : "") + (c.unread ? " unread" : ""));
              row.type = "button";
              var top = HL.el("div", "ibx-rt");
              top.appendChild(HL.el("b", null, nameOf(c)));
              top.appendChild(HL.el("small", null, when(c.updatedAt)));
              row.appendChild(top);
              row.appendChild(HL.el("span", "ibx-last", (c.last.from === "visitor" ? "" : c.last.from === "owner" ? "You: " : "Riley: ") + c.last.text));
              var tags = HL.el("div", "ibx-tags");
              tags.appendChild(HL.el("i", "ibx-topic t-" + (c.topic || "question"), TOP[c.topic] || "Question"));
              if (c.needsYou) tags.appendChild(HL.el("i", "ibx-need", "Needs you"));
              row.appendChild(tags);
              row.addEventListener("click", function () { open(c.id); });
              listEl.appendChild(row);
            });
          }
          function open(id) {
            sel = id;
            var c0 = items.filter(function (x) { return x.id === id; })[0];
            if (c0) c0.unread = false;
            drawList();
            thread.innerHTML = "";
            HL.api("/api/webchats/" + encodeURIComponent(id)).then(function (c) {
              thread.innerHTML = "";
              var th = HL.el("div", "ibx-th");
              var who = HL.el("div");
              who.appendChild(HL.el("b", null, nameOf(c)));
              var bits = [];
              if (c.contact && c.contact.phone) bits.push(c.contact.phone);
              if (c.contact && c.contact.email) bits.push(c.contact.email);
              who.appendChild(HL.el("small", null, bits.join(" · ") || "Hasn't left contact details yet"));
              th.appendChild(who);
              var tb = HL.el("div", "ibx-tb");
              if (c.leadId) {
                var lk = HL.el("button", "btn ghost sm", "Open in Customers");
                lk.type = "button";
                lk.addEventListener("click", function () { location.hash = "#/crm"; });
                tb.appendChild(lk);
              }
              var done = HL.el("button", "btn ghost sm", c.needsYou ? "Mark handled" : "Handled ✓");
              done.type = "button";
              done.disabled = !c.needsYou;
              done.addEventListener("click", function () {
                HL.post("/api/webchats/" + id + "/done", { done: true }).then(function () {
                  c0.needsYou = false; open(id);
                });
              });
              tb.appendChild(done);
              th.appendChild(tb);
              thread.appendChild(th);

              var msgs = HL.el("div", "ibx-msgs");
              c.messages.forEach(function (m) {
                var g = HL.el("div", "ibx-g " + m.from);
                g.appendChild(HL.el("span", "ibx-gw", m.from === "visitor" ? nameOf(c) : m.from === "owner" ? "You" : "Riley"));
                g.appendChild(HL.el("p", null, m.text));
                msgs.appendChild(g);
              });
              thread.appendChild(msgs);

              var f = HL.el("form", "ibx-f");
              var ta = HL.el("textarea");
              ta.rows = 2;
              ta.placeholder = c.ownerTookOver ? "Reply to " + nameOf(c) + "…" : "Step in and reply yourself — Riley will let you take over";
              var sb = HL.el("button", "btn", "Send");
              sb.type = "submit";
              f.appendChild(ta); f.appendChild(sb);
              f.addEventListener("submit", function (ev) {
                ev.preventDefault();
                if (!ta.value.trim()) return;
                sb.disabled = true;
                HL.post("/api/webchats/" + id + "/reply", { text: ta.value }).then(function () {
                  c0.needsYou = false; c0.last = { from: "owner", text: ta.value };
                  HL.toast("Sent — they'll see it in the chat on your site");
                  open(id);
                }).catch(function (e) { sb.disabled = false; HL.toast(e.message, true); });
              });
              thread.appendChild(f);
              if (c.contact && c.contact.email || c.contact && c.contact.phone) {
                thread.appendChild(HL.el("div", "ibx-hint", "If they've left the chat, contact them directly on " + bits.join(" or ") + "."));
              }
              msgs.scrollTop = msgs.scrollHeight;
            });
          }
          var first = items.filter(function (c) { return c.needsYou; })[0] || items[0];
          open(first.id);
        }

        // Customers with their own GoHighLevel location also get their
        // social/SMS/email inbox underneath.
        return HL.api("/api/inbox").then(function (g) {
          if (g && g.ok) return HL.pages.inboxGhl.render().then(function (el) { root.appendChild(el); return root; });
          return root;
        }).catch(function () { return root; });
      });
    },
  };

  /* The inbox is real now — it reads GoHighLevel's conversations. It is also
     off for anyone on HarperLinks' shared publishing location, because there
     we genuinely cannot tell one customer's messages from another's. That's a
     boundary, not a fault, so it says so in those words. The old page was a
     list of six channels each labelled "needs Meta approval", which was honest
     but did nothing. */
  HL.pages.inboxGhl = {
    title: "Chat bubble",
    render: function () {
      return HL.api("/api/inbox").then(function (r) {
        var root = HL.el("div");
        if (!r.ok) {
          root.appendChild(HL.emptyState(
            r.reason === "shared-location" ? "" : "",
            r.message || "The inbox isn't available yet."));
          return root;
        }

        var p = HL.panel("Messages", r.total ? r.total + " conversation" + (r.total === 1 ? "" : "s") : "");
        var b = HL.el("div", "panel-body");
        if (!r.conversations.length) {
          b.appendChild(HL.el("p", "pf-detail", "Nothing yet. DMs, SMS and emails land here as they arrive."));
        }
        r.conversations.forEach(function (c) {
          var row = HL.el("div", "lrow");
          var main = HL.el("div", "lmain");
          var nameLine = HL.el("div", "lname", c.name);
          nameLine.appendChild(HL.el("span", "pill-st grey", c.channel));
          if (c.unread) nameLine.appendChild(HL.el("span", "pill-st", String(c.unread) + " new"));
          main.appendChild(nameLine);
          main.appendChild(HL.el("div", "lsub", c.lastMessage || "—"));
          row.appendChild(main);
          row.style.cursor = "pointer";
          row.addEventListener("click", function () { openThread(c, r.canReply); });
          b.appendChild(row);
        });
        p.appendChild(b);
        root.appendChild(p);
        return root;
      });

      function openThread(c, canReply) {
        HL.api("/api/inbox/" + encodeURIComponent(c.id)).then(function (t) {
          var body = HL.el("div");
          if (!t.ok) { body.appendChild(HL.el("p", "pf-detail", t.message || "Couldn't open that.")); return HL.modal(c.name, body); }
          t.messages.forEach(function (m) {
            var line = HL.el("div");
            line.style.cssText = "padding:7px 0;font-size:13.5px;border-bottom:1px solid var(--line)";
            line.appendChild(HL.el("div", "pf-detail", (m.inbound ? c.name : "You") + " · " + HL.fmtDay(m.at)));
            line.appendChild(HL.el("div", null, m.call
              ? "Call — " + m.call.status + (m.call.seconds ? " (" + m.call.seconds + "s)" : "")
              : m.body || "—"));
            body.appendChild(line);
          });
          if (!canReply) {
            body.appendChild(HL.el("p", "pf-detail", "Replying isn't switched on yet — that's on us."));
            return HL.modal(c.name, body);
          }
          var box = document.createElement("textarea");
          box.className = "textarea"; box.placeholder = "Reply on " + c.channel + "…";
          body.appendChild(HL.field("Your reply", box));
          HL.modal(c.name, body, function () {
            return HL.post("/api/inbox/reply", { contactId: c.contactId, channel: c.channel, message: box.value })
              .then(function () { HL.toast("Sent"); HL.navigate(); });
          }, "Send");
        }).catch(function (e) { HL.toast(e.message, true); });
      }
    },
  };

  HL.pages.billing = {
    title: "Billing",
    // Built from /api/billing/catalog and /api/credits rather than a list
    // typed out here. The hand-written one had drifted badly: three plans
    // where the website sells four, feature bullets from before credits
    // existed, and "AI phone receptionist" sold as a paid feature while the
    // website says it is still in development. A paywall that contradicts
    // the sales page is worse than a plain one.
    render: function () {
      var root = HL.el("div");
      var wrap = HL.el("div", "cb-loading", "Loading…");
      root.appendChild(wrap);

      Promise.all([HL.api("/api/credits"), HL.api("/api/billing/catalog")])
        .then(function (res) {
          var credits = res[0], cat = res[1];
          var isAdmin = HL.user && HL.user.role === "admin";
          var mine = isAdmin ? null : (credits.plan && credits.plan.id) || cat.plan;
          var plans = cat.plans || [];
          var mineIdx = plans.findIndex(function (p) { return p.id === mine; });
          // The one we'd like them on: the tier above theirs. The page's one
          // job is to make that single step feel obvious — not to sell four
          // things at once.
          var reco = mineIdx >= 0 && mineIdx < plans.length - 1 ? plans[mineIdx + 1] : null;
          wrap.innerHTML = "";

          if (isAdmin) {
            /* HQ has no subscription, so this page used to be one line
               saying so, followed by the price list. That is why it reads
               as boring: there was nothing on it ABOUT this business.

               HQ doesn't pay a plan — it pays for the AI. So the top of the
               page is the one real number Stone has here: what the model
               has cost this month against the cap. /api/budget is already
               enforced server-side before any paid call, so this is the
               same figure that actually stops work when it runs out. */
            var hq = HL.el("div", "bill-hero bill-hq");
            HL.api("/api/budget").then(function (b) {
              var spent = Number(b.spent || 0), cap = Number(b.cap || 0);
              var pct = cap ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
              hq.innerHTML = "";
              var l = HL.el("div", "bill-hero-m");
              l.appendChild(HL.el("span", "bill-label", "AI spend this month"));
              var big = HL.el("b", "bill-big");
              big.textContent = "A$" + spent.toFixed(2);
              l.appendChild(big);
              l.appendChild(HL.el("span", "bill-sub",
                "of A$" + cap.toFixed(2) + " capped" + (b.month ? " \u00b7 " + b.month : "")));
              hq.appendChild(l);

              var meter = HL.el("div", "bill-meter");
              var fill = HL.el("i");
              fill.style.width = pct + "%";
              if (pct >= (b.config && b.config.warnAtPercent || 80)) fill.className = "warn";
              meter.appendChild(fill);
              var mw = HL.el("div", "bill-meter-w");
              mw.appendChild(meter);
              mw.appendChild(HL.el("span", "bill-sub",
                b.exhausted
                  ? "Cap reached \u2014 paid work is paused until next month."
                  : "A$" + Number(b.remaining || 0).toFixed(2) + " left before work pauses."));
              hq.appendChild(mw);
              wrap.insertBefore(hq, wrap.firstChild);
            }).catch(function () { /* no budget endpoint, no panel */ });

            wrap.appendChild(HL.el("p", "sec-intro",
              "What customers can buy. They see their own plan and balance in place of the panel above."));
          } else {
            var now = HL.el("div", "bill-now");
            var left = HL.el("div");
            left.innerHTML = "<span class='bill-label'>Your plan</span>"
              + "<b>" + HL.esc((credits.plan && credits.plan.name) || mine) + "</b>"
              + "<span class='bill-sub'>A$" + ((credits.plan && credits.plan.priceAUD) || 0)
              + "/month · " + Number(credits.allowance || 0).toLocaleString("en-AU") + " credits</span>";
            now.appendChild(left);
            var bal = HL.el("div", "bill-bal");
            bal.innerHTML = "<span class='bill-label'>Credits left</span><b>"
              + Number(credits.balance || 0).toLocaleString("en-AU") + "</b>"
              + (credits.resetsAt ? "<span class='bill-sub'>resets "
                  + new Date(credits.resetsAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })
                  + "</span>" : "");
            now.appendChild(bal);
            var top = HL.el("button", "btn sm", "Top up credits");
            top.addEventListener("click", function () { HL.openTopup && HL.openTopup(); });
            now.appendChild(top);
            wrap.appendChild(now);

            /* How much of the month is gone, as a bar. "Credits left: 640"
               is a number; a bar is a feeling, and this is the one thing on
               a billing page a customer actually watches. Both figures are
               real — allowance from the plan, used from the ledger. */
            var allow = Number(credits.allowance || 0);
            var used = Number(credits.used || 0);
            if (allow > 0) {
              var pctUsed = Math.min(100, Math.round((used / allow) * 100));
              var um = HL.el("div", "bill-usage");
              var ub = HL.el("div", "bill-meter");
              var uf = HL.el("i");
              uf.style.width = pctUsed + "%";
              if (pctUsed >= 80) uf.className = "warn";
              ub.appendChild(uf);
              um.appendChild(ub);
              um.appendChild(HL.el("span", "bill-sub",
                used.toLocaleString("en-AU") + " of " + allow.toLocaleString("en-AU")
                + " credits used this month"
                + (credits.runOutAt
                    ? " \u00b7 on track to run out " + new Date(credits.runOutAt)
                        .toLocaleDateString("en-AU", { day: "numeric", month: "short" })
                    : "")));
              wrap.appendChild(um);
            }
          }

          // One sentence, then four quiet cards. Every plan has every
          // feature, so a card is: price, credits, the one or two things
          // that genuinely differ. The old five-bullet columns made people
          // compare instead of decide.
          wrap.appendChild(HL.el("p", "bill-all",
            "Every plan includes all six AI specialists and every feature — "
            + "they differ by how much your team can do each month."));

          var grid = HL.el("div", "bill-plans");
          plans.forEach(function (pl) {
            var isMine = pl.id === mine;
            var isReco = reco && pl.id === reco.id;
            var c = HL.el("div", "bill-plan" + (isMine ? " is-current" : "") + (isReco ? " is-reco" : ""));

            if (isReco) c.appendChild(HL.el("div", "bill-badge", "Recommended"));
            else if (isMine) c.appendChild(HL.el("div", "bill-badge mine", "Your plan"));

            c.appendChild(HL.el("div", "bill-name", pl.name));
            var pr = HL.el("div", "bill-price");
            pr.innerHTML = "A$" + pl.priceAUD + "<span>/mo</span>";
            c.appendChild(pr);
            c.appendChild(HL.el("div", "bill-credits",
              Number(pl.monthlyCredits).toLocaleString("en-AU") + " credits a month"));

            // The step up, in their numbers — "3× what you have now" does
            // more selling than a feature list ever did.
            if (isReco && mineIdx >= 0) {
              var mult = pl.monthlyCredits / plans[mineIdx].monthlyCredits;
              c.appendChild(HL.el("div", "bill-mult",
                (mult % 1 ? mult.toFixed(1) : mult) + "× what you have now"));
            }

            // Only what's DIFFERENT, two lines max.
            [pl.rolloverMonths ? ("Unused credits roll over " + (pl.rolloverMonths > 1 ? "two months" : "a month")) : null,
             pl.topupDiscount ? (Math.round(pl.topupDiscount * 100) + "% off every top-up") : null,
             pl.launchPackIncluded ? "Launch Pack included" : null,
            ].filter(Boolean).slice(0, 2).forEach(function (f) {
              var r = HL.el("div", "bill-feat");
              r.innerHTML = "<span>✓</span> " + HL.esc(f);
              c.appendChild(r);
            });

            var b = HL.el("button", "btn sm" + (isReco ? "" : " ghost"),
              isMine ? "What you're on" : "Move to " + pl.name);
            if (isMine) {
              b.disabled = true;
            } else {
              // Changing plan is a conversation — we set accounts up by
              // hand. The modal says exactly what happens and hands them a
              // one-tap way to start it, instead of a toast that evaporates.
              b.addEventListener("click", function () {
                var body = HL.el("div");
                var gain = mineIdx >= 0
                  ? (Number(pl.monthlyCredits - plans[mineIdx].monthlyCredits).toLocaleString("en-AU")
                     + " more credits every month")
                  : Number(pl.monthlyCredits).toLocaleString("en-AU") + " credits every month";
                body.appendChild(HL.el("p", "bill-move",
                  gain + " for A$" + pl.priceAUD + "/month. Message us and we'll move you across today — "
                  + "nothing changes and nothing is charged until it's set up with you."));
                HL.modal("Move to " + pl.name, body, function () {
                  location.href = "mailto:hello@harperlinks.com?subject="
                    + encodeURIComponent("Move me to " + pl.name)
                    + "&body=" + encodeURIComponent("Hi — I'd like to move to the " + pl.name + " plan.");
                  return Promise.resolve();
                }, "Message us");
              });
            }
            c.appendChild(b);
            grid.appendChild(c);
          });
          wrap.appendChild(grid);

          // Setup work, bought from the same place as a top-up.
          var more = HL.el("button", "cb-more", "Set-up work and extras →");
          more.addEventListener("click", function () { HL.openPacks && HL.openPacks(); });
          wrap.appendChild(more);
        })
        .catch(function (err) {
          wrap.innerHTML = "";
          wrap.appendChild(HL.el("p", "sec-intro", String((err && err.message) || err)));
        });

      return Promise.resolve(root);
    },
  };

  /* Real brand marks — inline SVG in each brand's own colour, no tile behind
     them (Stone's rule: never a square behind an icon). */
  HL.BRAND_ICONS = {
    pinterest: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#E60023\" d=\"M12 2C6.477 2 2 6.477 2 12c0 4.237 2.636 7.855 6.356 9.312-.088-.791-.167-2.005.035-2.869.182-.78 1.176-4.971 1.176-4.971s-.3-.601-.3-1.489c0-1.395.809-2.436 1.816-2.436.856 0 1.27.643 1.27 1.414 0 .861-.549 2.149-.832 3.342-.236.999.501 1.814 1.486 1.814 1.783 0 3.154-1.88 3.154-4.594 0-2.402-1.726-4.082-4.19-4.082-2.855 0-4.53 2.141-4.53 4.354 0 .862.332 1.787.746 2.29a.3.3 0 0 1 .07.287c-.076.317-.246.999-.279 1.139-.044.183-.145.222-.335.134-1.25-.582-2.03-2.408-2.03-3.876 0-3.156 2.293-6.054 6.612-6.054 3.47 0 6.167 2.473 6.167 5.777 0 3.448-2.174 6.222-5.192 6.222-1.013 0-1.967-.527-2.293-1.149l-.624 2.379c-.226.868-.835 1.956-1.243 2.62A10 10 0 0 0 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2\"/></svg>",
    threads: "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M17.1 11.4q-.14-.07-.29-.13c-.17-3.12-1.87-4.9-4.73-4.92h-.04c-1.71 0-3.13.73-4.01 2.06l1.57 1.08c.65-.99 1.68-1.2 2.44-1.2h.03c.94.01 1.65.28 2.11.81.33.38.56.91.67 1.58a12 12 0 0 0-2.65-.13c-2.67.15-4.39 1.71-4.27 3.87.06 1.1.61 2.04 1.54 2.65.79.52 1.8.77 2.86.71 1.4-.08 2.49-.61 3.26-1.59.58-.74.95-1.7 1.11-2.91.67.4 1.16.93 1.44 1.57.47 1.08.49 2.86-.96 4.31-1.27 1.27-2.8 1.82-5.11 1.84-2.56-.02-4.5-.84-5.76-2.44C5.14 16.96 4.53 14.87 4.5 12c.03-2.87.64-4.96 1.81-6.46C7.57 3.94 9.51 3.12 12.07 3.1c2.58.02 4.55.84 5.86 2.45.64.79 1.13 1.78 1.45 2.94l1.84-.49c-.39-1.42-1-2.65-1.84-3.67C17.71 2.27 15.24 1.19 12.08 1.17h-.01C8.91 1.19 6.47 2.28 4.82 4.41 3.35 6.3 2.59 8.93 2.56 12v.01c.03 3.06.79 5.69 2.26 7.58 1.65 2.13 4.09 3.22 7.25 3.24h.01c2.81-.02 4.79-.76 6.42-2.39 2.13-2.13 2.07-4.8 1.37-6.44-.5-1.18-1.46-2.13-2.77-2.6m-4.9 4.63c-1.17.07-2.39-.46-2.45-1.56-.04-.82.58-1.73 2.52-1.84q.33-.02.66-.02c.7 0 1.36.07 1.95.2-.22 2.76-1.52 3.16-2.68 3.22\"/></svg>",
    google: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#4285F4\" d=\"M21.6 12.23c0-.68-.06-1.33-.18-1.96H12v3.71h5.38a4.6 4.6 0 0 1-1.99 3.02v2.5h3.22c1.89-1.73 2.99-4.29 2.99-7.27\"/><path fill=\"#4285F4\" d=\"M12 22c2.7 0 4.96-.9 6.61-2.43l-3.22-2.5c-.9.6-2.04.95-3.39.95-2.6 0-4.81-1.76-5.6-4.12H3.07v2.58A10 10 0 0 0 12 22\"/><path fill=\"#4285F4\" d=\"M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.07a10 10 0 0 0 0 8.96z\"/><path fill=\"#4285F4\" d=\"M12 5.98c1.47 0 2.79.51 3.83 1.5l2.86-2.86C16.95 2.99 14.7 2 12 2a10 10 0 0 0-8.93 5.52L6.4 10.1c.79-2.36 3-4.12 5.6-4.12\"/></svg>",
    email: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#C9CED6\" d=\"M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5v.37l-8 4.6-8-4.6zm0 2.68V16.5A1.5 1.5 0 0 0 5.5 18h13a1.5 1.5 0 0 0 1.5-1.5v-6.32l-7.5 4.31a1 1 0 0 1-1 0z\"/></svg>",
    twitter: "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M13.9 10.6 20.4 3h-1.5l-5.6 6.6L8.8 3H3.6l6.8 9.9L3.6 21h1.5l5.9-6.9 4.7 6.9h5.2zM11.8 13l-.7-1-5.5-7.9h2.4l4.4 6.3.7 1 5.7 8.2h-2.4z\"/></svg>",
    anthropic: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#D97757\" d=\"M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z\"/></svg>",
    instagram: "<svg viewBox=\"-1 -1 26 26\"><defs><radialGradient id=\"hl-ig\" cx=\"30%\" cy=\"107%\" r=\"150%\"><stop offset=\"0\" stop-color=\"#FDF497\"/><stop offset=\".05\" stop-color=\"#FDF497\"/><stop offset=\".45\" stop-color=\"#FD5949\"/><stop offset=\".6\" stop-color=\"#D6249F\"/><stop offset=\".9\" stop-color=\"#285AEB\"/></radialGradient></defs><path fill=\"url(#hl-ig)\" d=\"M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077\"/></svg>",
    facebook: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#1877F2\" d=\"M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z\"/></svg>",
    tiktok: "<svg class=\"tt-logo\" style=\"filter:drop-shadow(-1px -1px 0 #25F4EE) drop-shadow(1px 1px 0 #FE2C55)\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z\"/></svg>",
    linkedin: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#0A66C2\" d=\"M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z\"/></svg>",
    youtube: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#FF0000\" d=\"M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z\"/></svg>",
    gcal: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#4285F4\" d=\"M18.316 5.684H24v12.632h-5.684V5.684zM5.684 24h12.632v-5.684H5.684V24zM18.316 5.684V0H1.895A1.894 1.894 0 0 0 0 1.895v16.421h5.684V5.684h12.632zm-7.207 6.25v-.065c.272-.144.5-.349.687-.617s.279-.595.279-.982c0-.379-.099-.72-.3-1.025a2.05 2.05 0 0 0-.832-.714 2.703 2.703 0 0 0-1.197-.257c-.6 0-1.094.156-1.481.467-.386.311-.65.671-.793 1.078l1.085.452c.086-.249.224-.461.413-.633.189-.172.445-.257.767-.257.33 0 .602.088.816.264a.86.86 0 0 1 .322.703c0 .33-.12.589-.36.778-.24.19-.535.284-.886.284h-.567v1.085h.633c.407 0 .748.109 1.02.327.272.218.407.499.407.843 0 .336-.129.614-.387.832s-.565.327-.924.327c-.351 0-.651-.103-.897-.311-.248-.208-.422-.502-.521-.881l-1.096.452c.178.616.505 1.082.977 1.401.472.319.984.478 1.538.477a2.84 2.84 0 0 0 1.293-.291c.382-.193.684-.458.902-.794.218-.336.327-.72.327-1.149 0-.429-.115-.797-.344-1.105a2.067 2.067 0 0 0-.881-.689zm2.093-1.931l.602.913L15 10.045v5.744h1.187V8.446h-.827l-2.158 1.557zM22.105 0h-3.289v5.184H24V1.895A1.894 1.894 0 0 0 22.105 0zm-3.289 23.5l4.684-4.684h-4.684V23.5zM0 22.105C0 23.152.848 24 1.895 24h3.289v-5.184H0v3.289z\"/></svg>",
    gmail: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#EA4335\" d=\"M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z\"/></svg>",
    stripe: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#635BFF\" d=\"M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z\"/></svg>",
    twilio: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#F22F46\" d=\"M12 0C5.381-.008.008 5.352 0 11.971V12c0 6.64 5.359 12 12 12 6.64 0 12-5.36 12-12 0-6.641-5.36-12-12-12zm0 20.801c-4.846.015-8.786-3.904-8.801-8.75V12c-.014-4.846 3.904-8.786 8.75-8.801H12c4.847-.014 8.786 3.904 8.801 8.75V12c.015 4.847-3.904 8.786-8.75 8.801H12zm5.44-11.76c0 1.359-1.12 2.479-2.481 2.479-1.366-.007-2.472-1.113-2.479-2.479 0-1.361 1.12-2.481 2.479-2.481 1.361 0 2.481 1.12 2.481 2.481zm0 5.919c0 1.36-1.12 2.48-2.481 2.48-1.367-.008-2.473-1.114-2.479-2.48 0-1.359 1.12-2.479 2.479-2.479 1.361-.001 2.481 1.12 2.481 2.479zm-5.919 0c0 1.36-1.12 2.48-2.479 2.48-1.368-.007-2.475-1.113-2.481-2.48 0-1.359 1.12-2.479 2.481-2.479 1.358-.001 2.479 1.12 2.479 2.479zm0-5.919c0 1.359-1.12 2.479-2.479 2.479-1.367-.007-2.475-1.112-2.481-2.479 0-1.361 1.12-2.481 2.481-2.481 1.358 0 2.479 1.12 2.479 2.481z\"/></svg>",
    whatsapp: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#25D366\" d=\"M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z\"/></svg>",
    shopify: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#95BF47\" d=\"M15.337 23.979l7.216-1.561s-2.604-17.613-2.625-17.73c-.018-.116-.114-.192-.211-.192s-1.929-.136-1.929-.136-1.275-1.274-1.439-1.411c-.045-.037-.075-.057-.121-.074l-.914 21.104h.023zM11.71 11.305s-.81-.424-1.774-.424c-1.447 0-1.504.906-1.504 1.141 0 1.232 3.24 1.715 3.24 4.629 0 2.295-1.44 3.76-3.406 3.76-2.354 0-3.54-1.465-3.54-1.465l.646-2.086s1.245 1.066 2.28 1.066c.675 0 .975-.545.975-.932 0-1.619-2.654-1.694-2.654-4.359-.034-2.237 1.571-4.416 4.827-4.416 1.257 0 1.875.361 1.875.361l-.945 2.715-.02.01zM11.17.83c.136 0 .271.038.405.135-.984.465-2.064 1.639-2.508 3.992-.656.213-1.293.405-1.889.578C7.697 3.75 8.951.84 11.17.84V.83zm1.235 2.949v.135c-.754.232-1.583.484-2.394.736.466-1.777 1.333-2.645 2.085-2.971.193.501.309 1.176.309 2.1zm.539-2.234c.694.074 1.141.867 1.429 1.755-.349.114-.735.231-1.158.366v-.252c0-.752-.096-1.371-.271-1.871v.002zm2.992 1.289c-.02 0-.06.021-.078.021s-.289.075-.714.21c-.423-1.233-1.176-2.37-2.508-2.37h-.115C12.135.209 11.669 0 11.265 0 8.159 0 6.675 3.877 6.21 5.846c-1.194.365-2.063.636-2.16.674-.675.213-.694.232-.772.87-.075.462-1.83 14.063-1.83 14.063L15.009 24l.927-21.166z\"/></svg>",
    wordpress: "<svg viewBox=\"-1 -1 26 26\"><path fill=\"#3B8FC2\" d=\"M21.469 6.825c.84 1.537 1.318 3.3 1.318 5.175 0 3.979-2.156 7.456-5.363 9.325l3.295-9.527c.615-1.54.82-2.771.82-3.864 0-.405-.026-.78-.07-1.11m-7.981.105c.647-.03 1.232-.105 1.232-.105.582-.075.514-.93-.067-.899 0 0-1.755.135-2.88.135-1.064 0-2.85-.15-2.85-.15-.585-.03-.661.855-.075.885 0 0 .54.061 1.125.09l1.68 4.605-2.37 7.08L5.354 6.9c.649-.03 1.234-.1 1.234-.1.585-.075.516-.93-.065-.896 0 0-1.746.138-2.874.138-.2 0-.438-.008-.69-.015C4.911 3.15 8.235 1.215 12 1.215c2.809 0 5.365 1.072 7.286 2.833-.046-.003-.091-.009-.141-.009-1.06 0-1.812.923-1.812 1.914 0 .89.513 1.643 1.06 2.531.411.72.89 1.643.89 2.977 0 .915-.354 1.994-.821 3.479l-1.075 3.585-3.9-11.61.001.014zM12 22.784c-1.059 0-2.081-.153-3.048-.437l3.237-9.406 3.315 9.087c.024.053.05.101.078.149-1.12.393-2.325.609-3.582.609M1.211 12c0-1.564.336-3.05.935-4.39L7.29 21.709C3.694 19.96 1.212 16.271 1.211 12M12 0C5.385 0 0 5.385 0 12s5.385 12 12 12 12-5.385 12-12S18.615 0 12 0\"/></svg>",
    videoai: "<svg class=\"tt-logo\" viewBox=\"-1 -1 26 26\"><path fill=\"#161823\" d=\"M8 7.5l9 4.5-9 4.5v-9z\"/></svg>",
  };

  /* ===================== Customer Accounts (admin only) ===================== */
  // HQ -> Customer Accounts lives in hq-accounts.js (Dec 10 redesign).
})();

/* ---------- Phone: Harper, the AI receptionist, answering calls ---------- */
(function () {
  function panel(title, hint) {
    var p = HL.el("div", "panel"), h = HL.el("div", "panel-head");
    h.appendChild(HL.el("h2", null, title));
    if (hint) h.appendChild(HL.el("span", "hint", hint));
    p.appendChild(h);
    var b = HL.el("div", "panel-body"); p.appendChild(b);
    return { el: p, body: b };
  }
  function spoken(n) { return String(n || "").replace(/^\+61/, "0").replace(/^(\d{2})(\d{4})(\d{4})$/, "$1 $2 $3").replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3"); }
  var OUT = { booked: "Booked", message: "Took a message", transferred: "Put through to you", answered: "Answered" };
  function when(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) + ", " + d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  }

  HL.pages.phone = {
    title: "Phone",
    render: function () {
      /* Dec 12: phone answering is not working yet (no phone provider), so the
         page is locked for every plan until it is. */
      if (HL.PHONE_LOCKED !== false) {
        var lk = HL.el("div", "ph-locked");
        var ic = HL.el("div", "ph-lock-ic");
        ic.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
        lk.appendChild(ic);
        lk.appendChild(HL.el("h2", null, "Phone answering is coming soon"));
        lk.appendChild(HL.el("p", null, "Harper will answer your business calls, book appointments and take messages. We are finishing it now, and nothing is charged for it until it is ready."));
        lk.appendChild(HL.el("span", "ph-lock-pill", "Coming soon"));
        return Promise.resolve(lk);
      }
      return HL.api("/api/phone").then(function (d) {
        var root = HL.el("div", "ph");
        var line = d && d.line, calls = (d && d.calls) || [];

        if (d && d.notOnPlan) {
          var up = panel("Your AI receptionist", "Professional and up");
          up.body.appendChild(HL.el("p", "ph-lead", "Harper answers your business calls 24/7: answering questions, booking appointments, taking messages, and putting callers through to you."));
          up.body.appendChild(HL.el("p", "ph-note", "The phone receptionist comes with the Professional, Business and Enterprise plans. Calls use 50 credits a minute."));
          var go = HL.el("a", "cr-btn primary", "See plans"); go.href = "#/billing";
          up.body.appendChild(go);
          root.appendChild(up.el || up);
          return root;
        }
        var top = panel("Your AI receptionist", line ? (line.enabled ? "Answering calls" : "Paused") : "Not set up yet");
        if (!line) {
          top.body.appendChild(HL.el("p", "ph-lead", "Harper will answer your business calls 24/7: answering questions, booking appointments into your calendar, taking messages, and putting callers through to you when they need a person."));
          top.body.appendChild(HL.el("p", "ph-note", "Your own phone number is being set up by the HarperLinks team. Once it's ready, it shows here, and you can forward your existing business line to it."));
        } else {
          var big = HL.el("div", "ph-num");
          big.appendChild(HL.el("span", "ph-num-l", "Your HarperLinks number"));
          big.appendChild(HL.el("b", null, spoken(line.number)));
          top.body.appendChild(big);
          top.body.appendChild(HL.el("p", "ph-note", "Give customers this number, or forward your existing business line to it. Harper picks up straight away. Callers can press 0 at any time to reach you."));

          var fwd = HL.el("input", "input"); fwd.type = "tel"; fwd.value = line.forwardTo ? spoken(line.forwardTo) : ""; fwd.placeholder = "0400 000 000";
          top.body.appendChild(HL.field("Put callers through to", fwd, "Your mobile. Harper transfers here when a caller asks for a person."));
          var gr = HL.el("input", "input"); gr.value = line.greeting || ""; gr.placeholder = "Hi, thanks for calling. This is Harper, how can I help?";
          top.body.appendChild(HL.field("Greeting", gr, "What Harper says when she answers. Leave blank for the standard one."));
          var on = HL.el("label", "ph-on"); var cb = HL.el("input"); cb.type = "checkbox"; cb.checked = line.enabled !== false;
          on.appendChild(cb); on.appendChild(HL.el("span", null, "Harper answers calls"));
          top.body.appendChild(on);
          var save = HL.el("button", "btn", "Save");
          save.onclick = function () {
            var raw = fwd.value.replace(/[^\d+]/g, "");
            if (raw && raw.charAt(0) === "0") raw = "+61" + raw.slice(1);
            save.disabled = true;
            HL.api("/api/phone", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ forwardTo: raw, greeting: gr.value.trim(), enabled: cb.checked }) })
              .then(function (r) { save.disabled = false; if (r && r.ok) HL.toast("Saved"); else HL.toast((r && r.error) || "Couldn't save", true); })
              .catch(function () { save.disabled = false; HL.toast("Couldn't save", true); });
          };
          top.body.appendChild(save);
        }
        root.appendChild(top.el);

        var log = panel("Calls", calls.length ? calls.length + " recent" : "");
        if (!calls.length) {
          log.body.appendChild(HL.el("p", "ph-empty", line ? "No calls yet. When someone rings, the call, what was said and what Harper did will show here." : "Calls will show here once your number is live."));
        }
        calls.forEach(function (c) {
          var row = HL.el("details", "ph-call" + (c.urgent ? " urgent" : ""));
          var sum = HL.el("summary");
          sum.appendChild(HL.el("b", null, (c.name ? c.name + " · " : (c.message && c.message.name && c.message.name !== "Caller" ? c.message.name + " · " : "")) + spoken(c.from || "Unknown number")));
          sum.appendChild(HL.el("span", "ph-out", (c.urgent ? "Urgent · " : "") + (OUT[c.outcome] || "Answered")));
          sum.appendChild(HL.el("span", "ph-when", when(c.startedAt) + " · " + Math.max(1, Math.round((c.seconds || 0) / 60)) + " min"));
          row.appendChild(sum);
          if (c.message && c.message.text) row.appendChild(HL.el("p", "ph-msg", "Message: " + c.message.text));
          var tr = HL.el("div", "ph-tr");
          (c.transcript || []).forEach(function (t) {
            var l = HL.el("p", "ph-t " + (t.who === "harper" ? "h" : "c"));
            l.appendChild(HL.el("b", null, t.who === "harper" ? "Harper" : "Caller"));
            l.appendChild(document.createTextNode(" " + t.text));
            tr.appendChild(l);
          });
          row.appendChild(tr);
          log.body.appendChild(row);
        });
        root.appendChild(log.el);
        return root;
      });
    },
  };
})();
