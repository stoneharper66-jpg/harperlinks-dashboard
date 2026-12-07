/* Shared AI chat builder (with visible thinking steps) + the Social Media page. */
(function () {
  "use strict";
  var HL = window.HL;

  /* friendly labels for the bot's tool steps */
  HL.STEP_LABELS = {
    ingest_website: "Reading the website",
    get_business_profile: "Checking what I know about the business",
    get_knowledge: "Checking the knowledge base",
    create_post: "Writing content",
    schedule_post: "Scheduling it",
    list_scheduled_posts: "Checking the calendar",
    update_post: "Updating a post",
    create_lead: "Saving the lead to the CRM",
    book_appointment: "Checking the calendar & booking",
    add_task: "Adding the task",
    list_automations: "Checking your automations",
    list_automation_options: "Checking what automations can do",
    create_automation: "Building the automation",
    test_automation: "Testing the automation",
    get_website: "Checking your website",
    build_website: "Building the website",
    edit_website: "Editing the website",
    publish_website: "Running the security scan & publishing",
    get_website_html: "Reading the site's code",
    generate_image: "Designing the image",
    generate_video: "Producing the video",
    manage_employee: "Updating your AI team",
    get_usage: "Checking your usage",
    get_insights: "Reading your performance numbers",
    research_competitor: "Studying the competitor's website",
    list_tasks: "Checking your tasks",
    complete_task: "Ticking off the task",
    open_page: "Opening the page for you",
    remember: "Making a note to remember",
    recall: "Checking what I remember",
    forget: "Forgetting that",
  };

  /* ---------- the shared chat panel ---------- */
  HL.buildChat = function (opts) {
    opts = opts || {};
    var panel, scroll;
    if (opts.bare) {
      panel = HL.el("div", "cc-chat");
      scroll = HL.el("div", "cc-scroll");
      panel.appendChild(scroll);
    } else {
      panel = HL.el("section", "panel chat-panel");
      if (opts.tall) panel.classList.add("chat-tall");
      var head = HL.el("div", "panel-head");
      head.appendChild(HL.el("h2", null, opts.title || "Your AI team"));
      head.appendChild(HL.el("span", "hint", opts.hint || "Tell it what you need — it does the work"));
      var fresh = HL.el("button", "btn ghost sm chat-fresh", "Start fresh");
      fresh.title = "Clears this conversation. What the AI remembers about your business stays.";
      fresh.addEventListener("click", function () {
        if (!confirm("Clear this conversation? What your AI remembers about the business stays saved.")) return;
        HL.post("/api/chat/clear", { thread: thread }).then(function () { HL.navigate(); });
      });
      head.appendChild(fresh);
      panel.appendChild(head);
      scroll = HL.el("div", "chat-scroll");
      panel.appendChild(scroll);
    }

    function addMsg(kind, text) {
      var el = HL.el("div", "msg " + kind, text);
      scroll.appendChild(el);
      scroll.scrollTop = scroll.scrollHeight;
      return el;
    }

    /* The thread this panel is talking in. Stable (per employee, not per page
       load), so the conversation is still there after a refresh. */
    var thread = opts.thread || opts.employee || "main";

    var greetEl = null;
    if (opts.greet) {
      greetEl = HL.el("div", "msg bot", opts.greet);
      if (opts.greetSmall) {
        var sm = HL.el("span", "small", opts.greetSmall);
        greetEl.appendChild(sm);
      }
      scroll.appendChild(greetEl);
    }

    /* The same line, rebuilt from a saved transcript. No timer: how long a
       turn took yesterday was never recorded, and inventing a number would
       be the easiest lie in the file. */
    function addThinking(steps) {
      if (!steps || !steps.length) return;
      var line = HL.thoughtLine({ working: false, collapsible: true, showTimer: false });
      steps.forEach(function (st) {
        var r = HL.el("div", "think-row");
        r.appendChild(HL.statusMark({
          status: st.ok ? "done" : "failed",
          label: HL.STEP_LABELS[st.tool] || st.tool,
        }));
        line.addRow(r);
      });
      line.step("Did " + steps.length + " step" + (steps.length > 1 ? "s" : ""));
      scroll.appendChild(line);
      scroll.scrollTop = scroll.scrollHeight;
    }

    /* A thinking block that fills in while the work is happening.
       Every row is driven by a real server event — a row only appears because
       the bot actually started that tool, and only ticks when it really
       finished. Nothing here is on a timer. */
    function startLiveThinking() {
      var line = HL.thoughtLine({
        label: "Thinking\u2026",
        doneLabel: "Thought for",
        showTimer: true,
        collapsible: true,
        collapseOnSettle: true,
      });
      scroll.appendChild(line);
      scroll.scrollTop = scroll.scrollHeight;

      var startedAt = Date.now();
      var waiting = {}; // tool name -> marks started but not yet finished
      var live = [];    // every mark, so a stop can settle the unfinished ones
      var done = 0;
      function label(tool) { return HL.STEP_LABELS[tool] || tool; }

      return {
        head: function (t) { line.step(t); },
        // Who the server handed this turn to, and why. Shown as the first row
        // so the attribution arrives before the work does.
        routedTo: function (name, why) {
          if (!name) return;
          var r = HL.el("div", "think-row think-routed");
          r.appendChild(HL.statusMark({ status: "done", label: name + " took this" }));
          if (why) r.appendChild(HL.el("i", "routed-why", why));
          line.addRow(r);
          line.step(name + " is on it\u2026");
          scroll.scrollTop = scroll.scrollHeight;
        },
        toolStart: function (tool) {
          var r = HL.el("div", "think-row");
          var mark = HL.statusMark({ status: "running", label: label(tool) });
          r.appendChild(mark);
          line.addRow(r);
          // the line says what is happening right now, because the server
          // just said a tool really started
          line.step(label(tool) + "\u2026");
          (waiting[tool] = waiting[tool] || []).push(mark);
          live.push(mark);
          scroll.scrollTop = scroll.scrollHeight;
        },
        // A stopped turn leaves rows mid-flight. They aren't failures — the
        // work may well have finished server-side — so they read as cancelled.
        stopHere: function () {
          live.forEach(function (m) { if (m.dataset.status === "running") m.set("cancelled"); });
          line.settle("Stopped after " + line.seconds() + "s");
        },
        stepDone: function (tool, ok) {
          var mark = (waiting[tool] || []).shift();
          if (!mark) {
            var row = HL.el("div", "think-row");
            mark = HL.statusMark({ status: "pending", label: label(tool) });
            row.appendChild(mark);
            line.addRow(row);
            live.push(mark);
          }
          mark.set(ok ? "done" : "failed");
          done++;
          scroll.scrollTop = scroll.scrollHeight;
        },
        finish: function () {
          /* Hold the working state for a beat before settling.
             A keyless account answers in a few hundred milliseconds, so the
             thinking line appeared and collapsed inside one frame or two —
             you saw a flicker and then a result, which reads as nothing
             having happened. The floor is about how long a person needs to
             register that a line appeared, not about pretending to work:
             the timer still reports the real elapsed time, and if the turn
             genuinely took longer than the floor nothing waits at all. */
          var FLOOR = 650;
          var wait = Math.max(0, FLOOR - (Date.now() - startedAt));
          setTimeout(function () {
            // The step count is the useful part when tools ran; the bare
            // time is all there is when it only thought. settle() takes the
            // wording because step() is a no-op once settled.
            var secs = line.seconds();
            line.settle(done
              ? "Did " + done + " step" + (done > 1 ? "s" : "") + " in " + secs + "s"
              : null);
          }, wait);
        },
        remove: function () { line.remove(); },
      };
    }

    /* ---- live-build bench (engaged command centre) ---- */
    var benchLabel = null, benchBody = null;
    if (opts.bench) {
      benchLabel = HL.el("div", "bench-label");
      benchLabel.innerHTML = '<span class="bdot"></span><span class="btext">Live build</span>';
      opts.bench.appendChild(benchLabel);
      benchBody = HL.el("div");
      benchBody.style.cssText = "display:flex;flex-direction:column;gap:10px";
      opts.bench.appendChild(benchBody);
      benchBody.appendChild(HL.el("div", "bench-empty", "Whatever I build lands here as I make it — posts, videos, bookings, tasks."));
    }
    function benchStatus(working, text) {
      if (!benchLabel) return;
      benchLabel.classList.toggle("working", !!working);
      benchLabel.querySelector(".btext").textContent = text || (working ? "Building…" : "Live build");
      // while it's working and nothing has landed yet, show a shimmering
      // placeholder so the build area visibly "warms up" instead of sitting dead
      if (benchBody) {
        var hasItems = !!benchBody.querySelector(".bench-item");
        var skel = benchBody.querySelector(".bench-skel");
        if (working && !hasItems && !skel) {
          var emptyMsg = benchBody.querySelector(".bench-empty");
          if (emptyMsg) emptyMsg.remove();
          skel = HL.el("div", "bench-skel");
          skel.innerHTML = "<i></i><i></i><i></i>";
          benchBody.appendChild(skel);
        } else if ((!working || hasItems) && skel) {
          skel.remove();
        }
      }
    }
    function benchItem(action) {
      if (!benchBody) return;
      var empty = benchBody.querySelector(".bench-empty");
      if (empty) empty.remove();
      var skel = benchBody.querySelector(".bench-skel");
      if (skel) skel.remove();
      var rec = action.record;
      var kind = "", body = "", meta = [];
      if (action.type === "post" && rec) {
        kind = rec.isVideo ? "Video script · " + rec.platform : "Post · " + rec.platform;
        body = rec.content;
        meta.push('<span class="pill-st ' + rec.status + '">' + rec.status + "</span>");
        if (action.heldForApproval) meta.push('<span class="pill-st amber">awaiting approval</span>');
        if (rec.scheduledAt) meta.push('<span class="q-when">' + HL.esc(HL.fmtWhen(rec.scheduledAt)) + "</span>");
      } else if (action.type === "appointment" && rec) {
        kind = "Appointment";
        body = rec.customer_name + " — " + rec.service;
        meta.push('<span class="q-when">' + HL.esc(HL.fmtWhen(rec.startsAt)) + "</span>");
      } else if (action.type === "lead" && rec) {
        kind = "Lead";
        body = rec.name + (rec.interest ? " — " + rec.interest : "");
        meta.push('<span class="pill-st new">new</span>');
      } else if (action.type === "task" && rec) {
        kind = "Task";
        body = rec.what;
        if (rec.dueAt) meta.push('<span class="q-when">due ' + HL.esc(HL.fmtWhen(rec.dueAt)) + "</span>");
      } else if (action.type === "profile" && action.profile) {
        kind = "Business learned";
        body = action.profile.name + " — " + (action.profile.tagline || action.profile.businessType);
      } else {
        return;
      }
      var el = HL.el("div", "bench-item");
      el.innerHTML = '<div class="bi-kind"></div><div class="bi-body"></div>' + (meta.length ? '<div class="bi-meta">' + meta.join("") + "</div>" : "");
      el.querySelector(".bi-kind").textContent = kind;
      el.querySelector(".bi-body").textContent = body;
      benchBody.prepend(el);
      opts.bench.scrollTop = 0;
    }

    function addActionCard(action) {
      var rec = action.record;
      var el;
      if (action.type === "post" && rec) {
        el = HL.el("div", "action-card");
        var kind = rec.isVideo ? "Video script" : rec.platform.charAt(0).toUpperCase() + rec.platform.slice(1) + " post";
        el.innerHTML = '<div class="ac-top">' + markHTML(rec.platform, true) +
          '<span class="ac-title">' + HL.esc(kind) + "</span></div>" +
          '<div class="ac-body"></div><div class="ac-meta"></div>';
        el.querySelector(".ac-body").textContent = rec.content + (rec.hashtags && rec.hashtags.length ? "\n" + rec.hashtags.map(function (h) { return "#" + h; }).join(" ") : "");
        var meta = el.querySelector(".ac-meta");
        meta.appendChild(HL.el("span", "pill-st " + rec.status, rec.status));
        if (action.heldForApproval) meta.appendChild(HL.el("span", "pill-st amber", "awaiting your approval"));
        if (rec.scheduledAt) meta.appendChild(HL.el("span", "q-when", HL.fmtWhen(rec.scheduledAt)));
        if (rec.isVideo) meta.appendChild(HL.el("span", "q-when", "script ready · footage needs Video AI"));
      }
      if (action.type === "lead" && rec) {
        el = HL.el("div", "action-card");
        el.innerHTML = '<div class="ac-top"><span class="ac-title">Lead captured</span></div><div class="ac-body"></div>';
        el.querySelector(".ac-body").textContent = rec.name + (rec.interest ? " — " + rec.interest : "");
      }
      if (action.type === "appointment" && rec) {
        el = HL.el("div", "action-card");
        el.innerHTML = '<div class="ac-top"><span class="ac-title">Appointment booked</span></div><div class="ac-body"></div>';
        el.querySelector(".ac-body").textContent = rec.customer_name + " — " + rec.service + ", " + HL.fmtWhen(rec.startsAt);
      }
      if (action.type === "task" && rec) {
        el = HL.el("div", "action-card");
        el.innerHTML = '<div class="ac-top"><span class="ac-title">Task added</span></div><div class="ac-body"></div>';
        el.querySelector(".ac-body").textContent = rec.what + (rec.dueAt ? " — due " + HL.fmtWhen(rec.dueAt) : "");
      }
      if (action.type === "profile" && action.profile) {
        el = HL.el("div", "action-card");
        el.innerHTML = '<div class="ac-top"><span class="ac-title">Business learned</span></div><div class="ac-body"></div>';
        el.querySelector(".ac-body").textContent = action.profile.name + " — " + (action.profile.tagline || action.profile.businessType);
      }
      if (el) {
        scroll.appendChild(el);
        scroll.scrollTop = scroll.scrollHeight;
      }
    }

    /* ---------- the conversation so far ----------
       Drawn from the server's saved transcript. Tool payloads are never
       replayed — only what was said and the step list, so a reloaded page
       looks like the chat you left, not a dump of machine chatter. */
    var histLoaded = false;
    function loadHistory() {
      if (histLoaded) return;
      histLoaded = true;
      HL.api("/api/chat/history?thread=" + encodeURIComponent(thread))
        .then(function (out) {
          var t = (out && out.transcript) || [];
          if (!t.length) return;
          // Older turns go above the greeting, which stays as the sign-off
          // line; simpler to just drop the greeting once there's real history.
          if (greetEl && greetEl.parentNode) greetEl.parentNode.removeChild(greetEl);
          var marker = HL.el("div", "chat-resume", "Earlier in this conversation");
          scroll.appendChild(marker);
          t.forEach(function (m) {
            if (m.role === "user") addMsg("user", m.text);
            else {
              if (m.steps && m.steps.length) addThinking(m.steps);
              if (m.text) addMsg("bot", m.text);
            }
          });
          scroll.scrollTop = scroll.scrollHeight;
        })
        .catch(function () { /* no history is not an error */ });
    }
    loadHistory();

    var sending = false;
    var firstSent = false;
    function send(text, addressed, modelId, effortId) {
      if (sending || !text.trim()) return;
      sending = true;
      if (!firstSent) {
        firstSent = true;
        if (opts.onFirstSend) opts.onFirstSend();
      }
      addMsg("user", text.trim());
      benchStatus(true);
      if (panel._bar) panel._bar.busy(true);

      // Who answers: this workspace's employee, or whoever the @ menu named.
      var who = opts.employee || addressed || undefined;
      var payload = {
        thread: thread, message: text.trim(), employee: who,
        model: modelId || undefined, effort: effortId || undefined,
      };
      var live = startLiveThinking();
      var settled = false;
      var startPage = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";
      var job = HL.jobStart ? HL.jobStart(startPage, text.trim().slice(0, 42)) : null;

      /* Stop. Aborting closes the connection and the server stops writing —
         but a tool already running finishes, because engine.respond has no
         cancel. So the transcript says so rather than implying the work was
         undone. */
      var ctrl = window.AbortController ? new AbortController() : null;
      var stopped = false;
      panel._abort = function () {
        if (settled || stopped) return;
        stopped = true;
        if (ctrl) ctrl.abort();
        live.stopHere();
        addMsg("bot", "Stopped. Anything already underway will still finish.");
        settled = true;
        benchStatus(false);
        release();
        if (job) HL.jobDone(job, "Stopped: " + text.trim().slice(0, 36), false);
      };

      function release() {
        sending = false;
        panel._abort = null;
        if (panel._bar) { panel._bar.busy(false); panel._bar.input.focus(); }
        if (HL.buddy) HL.buddy.done();
        HL.employeeBusy && HL.employeeBusy(who, false);
      }
      function land(out) {
        settled = true;
        live.finish();
        // A navigate action is the AI genuinely driving the app: the buddy
        // walks to that part of the sidebar and the page actually changes.
        var nav = (out.actions || []).filter(function (a) { return a.type === "navigate"; })[0];
        (out.actions || []).forEach(function (a) {
          if (a.type === "navigate") return;
          opts.bench ? benchItem(a) : addActionCard(a);
        });
        if (nav && HL.buddy) HL.buddy.goToPage(nav.page, nav.why);
        else if (nav) location.hash = "#/" + nav.page;
        if (out.reply) addMsg("bot", out.reply);
        benchStatus(false);
        release();
        if (job) HL.jobDone(job, (out.steps || []).length
          ? "Done — " + out.steps.length + " step" + (out.steps.length > 1 ? "s" : "") + ": " + text.trim().slice(0, 36)
          : "Answered: " + text.trim().slice(0, 40), true);
        if (opts.onWorkDone) opts.onWorkDone(out);
      }
      function fail(msg) {
        settled = true;
        live.remove();
        benchStatus(false);
        addMsg("bot", "Sorry — " + msg);
        release();
        if (job) HL.jobDone(job, "Couldn't finish: " + text.trim().slice(0, 36), false);
      }

      // The buddy reacts to the same events the step list does — so when he
      // walks across the screen it's because a tool really started, not
      // because something told him to look busy.
      if (HL.buddy) HL.buddy.think(opts.employee ? "Thinking…" : null);

      HL.stream("/api/chat/stream", payload, function (ev) {
        if (ev.phase === "routed") {
          // The server picked an employee for an unaddressed turn. Say so —
          // automatic routing that happens silently is just unpredictability.
          live.routedTo(ev.name, ev.why);
          HL.employeeBusy && HL.employeeBusy(ev.employee, true);
        }
        else if (ev.phase === "model") { live.head("Thinking…"); if (job) HL.jobStep(job, "Thinking…"); }
        else if (ev.phase === "tool-start") {
          live.head("Working…"); live.toolStart(ev.tool);
          if (job) HL.jobStep(job, (HL.STEP_LABELS[ev.tool] || ev.tool.replace(/_/g, " ")) + "…");
          if (HL.buddy) HL.buddy.tool(ev.tool, HL.STEP_LABELS[ev.tool]);
          HL.employeeBusy && HL.employeeBusy(who, true);
        }
        else if (ev.phase === "step") {
          live.stepDone(ev.tool, ev.ok);
          if (HL.buddy) HL.buddy.step(ev.ok);
        }
        else if (ev.phase === "done") land(ev);
        else if (ev.phase === "error") fail(ev.error);
      }, ctrl && ctrl.signal)
        .then(function () {
          // stream closed without a final event — say so rather than hang
          if (!settled) fail("the connection dropped mid-answer.");
        })
        .catch(function () {
          // an abort is the user's own doing — _abort already settled it
          if (settled || stopped) return;
          // older browser, or the stream never opened: fall back to the plain
          // endpoint, which still works — just without live progress
          live.remove();
          HL.post("/api/chat", payload)
            .then(function (out) { addThinking(out.steps); land(out); })
            .catch(function (e) { fail(e.message); });
        });
    }

    if (opts.chips && opts.chips.length) {
      var chips = HL.el("div", "chips");
      opts.chips.forEach(function (c) {
        var b = HL.el("button", "chip", c);
        b.addEventListener("click", function () { send(c); });
        chips.appendChild(b);
      });
      panel.appendChild(chips);
    }

    /* The composer is the ported PromptBar. Only the controls that do
       something are present: the @ menu addresses the turn to one employee
       (the server takes `employee`, and src/guard.js enforces what that
       employee is allowed to do), the / menu writes a real instruction, and
       the send tile morphs into a stop square that aborts the stream.
       See public/ui-bits.js for what was left out, and why. */
    var form = HL.promptBar({
      className: opts.bare ? "pbar-bare" : "pbar-panel",
      placeholder: opts.placeholder || "Tell your AI team what to do…",
      placeholders: opts.bare ? opts.placeholders : null,
      // Addressing a turn only makes sense where the chat isn't already
      // somebody's — an employee's own workspace is scoped to them already.
      sources: opts.employee ? null : HL.chatSources(),
      commands: HL.chatCommands(),
      models: HL.chatModels(function () { if (panel._bar) panel._bar.modelsReady(); }),
      efforts: HL.chatEfforts(),
      onSend: function (text, meta) {
        send(text, meta && meta.employee, meta && meta.model, meta && meta.effort);
      },
      onStop: function () { if (panel._abort) panel._abort(); },
    });
    panel.appendChild(form);
    panel._bar = form;
    panel._send = function (t) { send(t); };
    return panel;
  };

  /* The @ menu: the six employees, read from the server so the list can never
     drift from who actually exists. The array is returned now and filled in
     place when the fetch lands, so the menu picks it up without a rebuild. */
  var empCache = null;
  HL.chatSources = function () {
    var list = [];
    function fill(emps) {
      emps.forEach(function (e) {
        list.push({
          key: e.id, name: e.name, insert: "",
          description: e.role + (e.enabled ? "" : " · paused"),
          icon: HL.botFace ? HL.botFace(e.id) : "",
        });
      });
    }
    if (empCache) { fill(empCache); return list; }
    HL.api("/api/employees").then(function (emps) { empCache = emps; fill(emps); }).catch(function () {});
    return list;
  };

  /* The models a turn can run on, read from the server so the list and the
     prices can't drift from what src/models.js will actually accept. Filled in
     place like the employee roster. Empty in demo mode: with no API key no
     model runs, so there is nothing to choose between and the button hides. */
  // The effort levels come down with the models on the same call, so this
  // just reads what that fetch already cached.
  var effortCache = [];
  HL.chatEfforts = function () { return effortCache; };

  var modelCache = null;
  HL.chatModels = function (onReady) {
    var list = [];
    function fill(models) {
      models.forEach(function (m) { list.push(m); });
      if (onReady) onReady(list);
    }
    if (modelCache) { fill(modelCache); return list; }
    HL.api("/api/models").then(function (d) {
      if (!d.live) return;              // demo mode — no model to pick
      modelCache = d.models || [];
      (d.efforts || []).forEach(function (e) { effortCache.push(e); });
      fill(modelCache);
    }).catch(function () {});
    return list;
  };

  /* The / menu writes a real instruction into the draft. These aren't hidden
     commands — what it inserts is what gets sent, and the model reads it as a
     sentence. Each one maps to work the tools can actually do. */
  HL.chatCommands = function () {
    return [
      { key: "week", name: "/plan-week", description: "Plan next week's content",
        insert: "Plan next week's content and schedule it." },
      { key: "catchup", name: "/catch-up", description: "What's happened lately",
        insert: "What's happened across the business since yesterday?" },
      { key: "chase", name: "/chase", description: "Chase uncontacted customers",
        insert: "Which customers haven't been contacted, and draft a follow-up for each." },
      { key: "book", name: "/book", description: "Take a booking",
        insert: "Book " },
      { key: "learn", name: "/learn-site", description: "Learn the business from a site",
        insert: "Ingest " },
    ];
  };

  /* ================= SOCIAL MEDIA PAGE ================= */
  var postsCache = [];
  var calCursor = null;

  // The queue draws the same real brand marks the rest of the page does.
  function platIcon(p) {
    return markHTML(p, true);
  }

  function buildCalendar() {
    var panel = HL.panel("Content calendar", "Dots = scheduled & published posts");
    var body = HL.el("div", "panel-body");
    panel.appendChild(body);
    if (!calCursor) { calCursor = new Date(); calCursor.setDate(1); }
    var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    function render() {
      body.innerHTML = "";
      var head = HL.el("div");
      head.style.cssText = "display:flex;align-items:center;justify-content:space-between;margin-bottom:10px";
      head.appendChild(HL.el("strong", null, MONTHS[calCursor.getMonth()] + " " + calCursor.getFullYear()));
      var navB = HL.el("div");
      ["‹", "›"].forEach(function (s, i) {
        var b = HL.el("button", "btn ghost sm", s);
        b.style.marginLeft = "6px";
        b.addEventListener("click", function () { calCursor.setMonth(calCursor.getMonth() + (i ? 1 : -1)); render(); });
        navB.appendChild(b);
      });
      head.appendChild(navB);
      body.appendChild(head);
      var grid = HL.el("div", "bigcal-grid");
      ["Mo","Tu","We","Th","Fr","Sa","Su"].forEach(function (d) { grid.appendChild(HL.el("div", "bigcal-dow", d)); });
      var y = calCursor.getFullYear(), m = calCursor.getMonth();
      var startOffset = (new Date(y, m, 1).getDay() + 6) % 7;
      var days = new Date(y, m + 1, 0).getDate();
      var today = new Date();
      for (var i = 0; i < startOffset; i++) grid.appendChild(HL.el("div", "bigcal-day dim"));
      for (var d = 1; d <= days; d++) {
        var dow = new Date(y, m, d).getDay();
        var cell = HL.el("div", "bigcal-day" + (dow === 0 || dow === 6 ? " wknd" : ""));
        if (d === today.getDate() && m === today.getMonth() && y === today.getFullYear()) cell.classList.add("today");
        cell.appendChild(HL.el("div", "dnum", String(d)));
        var dayPosts = postsCache.filter(function (p) {
          var t = p.scheduledAt || p.publishedAt;
          if (!t || p.status === "cancelled") return false;
          var pd = new Date(t);
          return pd.getFullYear() === y && pd.getMonth() === m && pd.getDate() === d;
        });
        if (dayPosts.length) cell.classList.add("has");
        dayPosts.slice(0, 3).forEach(function (p) {
          var ev = HL.el("div", "bigcal-ev plat-" + p.platform + (p.status === "published" ? " done" : ""));
          // the actual picture going out, not just a dot
          var thumb = p.mediaFile && !/\.mp4$/.test(p.mediaFile) ? "/api/media/file/" + p.mediaFile
                    : p.mediaUrl || null;
          ev.innerHTML = (thumb
              ? '<img class="ev-thumb" src="' + HL.esc(thumb) + '" loading="lazy" alt="">'
              : '<i class="ev-dot"></i>') +
            "<span>" + HL.esc((p.isVideo ? "🎬 " : "") + p.content.slice(0, 24)) + "</span>";
          ev.title = p.platform + " · " + p.status + " — click to edit";
          ev.addEventListener("click", function (e2) {
            e2.stopPropagation();
            postEditor(p, function () { HL.navigate(); });
          });
          cell.appendChild(ev);
        });
        if (dayPosts.length > 3) cell.appendChild(HL.el("div", "bigcal-more", "+" + (dayPosts.length - 3) + " more"));
        grid.appendChild(cell);
      }
      body.appendChild(grid);
    }
    render();
    panel._rerender = render;
    return panel;
  }

  // The full editor: see the actual picture or video, change anything about
  // the post, move it, pull it, bin it — or hand it back to Sage to improve.
  function postEditor(post, refresh) {
    var body = HL.el("div", "pe");

    if (post && (post.mediaFile || post.mediaUrl)) {
      var mw = HL.el("div", "pe-media");
      if (post.mediaFile && /\.mp4$/.test(post.mediaFile)) {
        var v = document.createElement("video");
        v.src = "/api/media/file/" + post.mediaFile;
        v.controls = true; v.muted = true; v.loop = true; v.playsInline = true;
        mw.appendChild(v);
      } else {
        var im = document.createElement("img");
        im.src = post.mediaFile ? "/api/media/file/" + post.mediaFile : post.mediaUrl;
        im.alt = "Post media";
        mw.appendChild(im);
      }
      if (post.mediaSource) mw.appendChild(HL.el("span", "pe-msrc", "Picture from " + post.mediaSource));
      body.appendChild(mw);
    }

    var platform = HL.select(["instagram", "facebook", "tiktok", "linkedin"], post ? post.platform : "instagram");
    var content = document.createElement("textarea");
    content.className = "textarea";
    content.rows = 4;
    content.value = post ? post.content : "";
    content.placeholder = "Write the caption…";
    var tags = HL.input("hashtags, comma separated", post ? (post.hashtags || []).join(", ") : "");

    var when = document.createElement("input");
    when.type = "datetime-local";
    when.className = "input";
    if (post && post.scheduledAt) {
      var d = new Date(post.scheduledAt);
      when.value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") +
        "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    }

    body.appendChild(HL.field("Platform", platform));
    body.appendChild(HL.field("Caption", content));
    body.appendChild(HL.field("Hashtags", tags));
    body.appendChild(HL.field(post && post.status === "scheduled" ? "Going out" : "Schedule it (blank = draft)", when));

    if (post) {
      var row = HL.el("div", "pe-actions");
      var improve = HL.el("button", "btn ghost sm", "✦ Ask Sage to improve it");
      improve.type = "button";
      improve.addEventListener("click", function () {
        HL.closeModal();
        var chat = document.querySelector(".chat-panel") || document.querySelector(".cc-chat");
        var send = chat && chat._send;
        if (send) send("Rework post " + post.id + " — keep the facts, make it stronger, and tell me what you changed.");
        else HL.toast("Open the chat and ask Sage to rework post " + post.id);
      });
      row.appendChild(improve);
      if (post.status === "scheduled") {
        var un = HL.el("button", "btn ghost sm", "Unschedule");
        un.type = "button";
        un.addEventListener("click", function () {
          HL.post("/api/posts/" + post.id, { status: "draft" }, "PATCH").then(function () {
            HL.toast("Back to drafts");
            HL.closeModal();
            refresh();
          });
        });
        row.appendChild(un);
      }
      var del = HL.el("button", "btn ghost sm danger", "Delete");
      del.type = "button";
      del.addEventListener("click", function () {
        if (!confirm("Delete this post for good?")) return;
        HL.post("/api/posts/" + post.id, null, "DELETE").then(function () {
          HL.toast("Deleted");
          HL.closeModal();
          refresh();
        });
      });
      row.appendChild(del);
      body.appendChild(row);
    }

    HL.modal(post ? "Edit post" : "New post", body, function () {
      var payload = {
        platform: platform.value,
        content: content.value,
        hashtags: tags.value.split(",").map(function (t) { return t.trim().replace(/^#/, ""); }).filter(Boolean),
      };
      if (when.value) {
        var picked = new Date(when.value);
        var already = post && post.scheduledAt && Math.abs(new Date(post.scheduledAt) - picked) < 60000;
        if (!already) payload.scheduledAt = picked.toISOString();
      }
      var req = post ? HL.post("/api/posts/" + post.id, payload, "PATCH") : HL.post("/api/posts", payload);
      return req.then(function () { HL.toast(post ? "Post updated" : "Post saved"); refresh(); });
    }, post ? "Save changes" : "Save post");
  }

  function buildQueue(refresh) {
    var approveCount = 0;
    var panel = HL.panel("Publishing queue", "");
    var headBtn = HL.el("button", "btn sm", "+ New post");
    headBtn.addEventListener("click", function () { postEditor(null, refresh); });
    panel.querySelector(".panel-head").appendChild(headBtn);
    var body = HL.el("div");
    body.style.cssText = "display:flex;flex-direction:column;gap:10px;padding:14px 16px;max-height:430px;overflow-y:auto";
    panel.appendChild(body);
    var visible = postsCache.filter(function (p) { return p.status !== "cancelled"; });
    visible.sort(function (a, b) { return new Date(a.scheduledAt || a.createdAt) - new Date(b.scheduledAt || b.createdAt); });
    panel.querySelector(".hint").textContent = visible.filter(function (p) { return p.status === "scheduled"; }).length + " scheduled · " +
      visible.filter(function (p) { return p.status === "draft"; }).length + " drafts";
    if (!visible.length) {
      body.appendChild(HL.blank({
        icon: HL.ICON_SOCIAL,
        title: "No posts yet",
        body: "Everything Sage writes waits here so you can read it before it goes out. Nothing publishes without your say-so.",
        action: "Ask Sage for a week of posts",
        onAction: function () { location.hash = "#/overview"; setTimeout(function () {
          var i = document.querySelector(".pbar-input");
          if (i) { i.value = "Write me 5 posts for next week"; i.focus(); }
        }, 400); },
        aside: "Or write one myself",
        onAside: function () { postEditor(null, refresh); },
      }));
      return panel;
    }
    var PAGE = 25, shown = 0;
    function renderSlice() {
      visible.slice(shown, shown + PAGE).forEach(renderItem);
      shown = Math.min(shown + PAGE, visible.length);
      if (moreBtn) {
        var left = visible.length - shown;
        moreBtn.textContent = "Show " + Math.min(PAGE, left) + " more · " + left + " still to come";
        moreBtn.hidden = left <= 0;
        body.appendChild(moreBtn);          // keep it last
      }
    }
    var moreBtn = HL.el("button", "btn ghost sm q-more");
    moreBtn.addEventListener("click", renderSlice);

    function renderItem(p) {
      var item = HL.el("div", "q-item");
      item.innerHTML = platIcon(p.platform) + '<div class="q-main"><div class="q-text"></div><div class="q-when"></div><div class="q-actions"></div></div>';
      item.querySelector(".q-text").textContent = (p.isVideo ? "VIDEO · " : "") + p.content;
      item.querySelector(".q-when").textContent = p.status === "published"
        ? "Went out " + HL.fmtWhen(p.publishedAt) + (p.simulated ? " (preview — platform not connected)" : " · live on " + p.platform)
        : p.scheduledAt ? HL.fmtWhen(p.scheduledAt) : "Draft — not scheduled";
      if (p.mediaFile) {
        var th = HL.el(p.mediaFile.slice(-4) === ".mp4" ? "video" : "img", "q-media");
        th.src = "/api/media/file/" + p.mediaFile;
        if (th.tagName === "VIDEO") { th.muted = true; th.loop = true; th.playsInline = true; th.autoplay = true; }
        item.insertBefore(th, item.querySelector(".q-main"));
      }
      var st = HL.el("span", "pill-st " + p.status, p.status);
      item.appendChild(st);
      // the whole card opens the editor; buttons still do their own thing
      item.style.cursor = "pointer";
      item.addEventListener("click", function (e2) {
        if (e2.target.closest("button")) return;
        postEditor(p, refresh);
      });
      var acts = item.querySelector(".q-actions");
      if (p.status === "draft") {
        // supervision in one click: the AI wrote it, the owner approves it
        var ok = HL.el("button", "q-approve", "Approve & schedule");
        ok.addEventListener("click", function () {
          ok.disabled = true; ok.textContent = "Scheduling…";
          var slot = "tomorrow " + (9 + (approveCount * 2) % 8) + "am";
          approveCount++;
          HL.post("/api/posts/" + p.id, { scheduledFor: slot }, "PATCH")
            .then(function () { HL.toast("Approved — going out " + slot); refresh(); })
            .catch(function (e) { HL.toast(e.message, true); refresh(); });
        });
        acts.appendChild(ok);
      }
      if (p.status !== "published") {
        var edit = HL.el("button", null, "Edit");
        edit.addEventListener("click", function () { postEditor(p, refresh); });
        acts.appendChild(edit);
        var cancel = HL.el("button", null, p.status === "scheduled" ? "Unschedule" : "Delete");
        cancel.addEventListener("click", function () {
          var req = p.status === "scheduled"
            ? HL.post("/api/posts/" + p.id, { status: "draft" }, "PATCH")
            : HL.api("/api/posts/" + p.id, { method: "DELETE" });
          req.then(refresh).catch(function (e) { HL.toast(e.message, true); });
        });
        acts.appendChild(cancel);
      }
      body.appendChild(item);
    }
    renderSlice();
    return panel;
  }

  /* ======================================================================
     SOCIAL — six rooms behind one route.

     #/social?tab=overview | inbox | studio | calendar | queue | analytics

     The split follows the data, not the diagram. Overview, Messages, Studio,
     Calendar and Queue all sit on records that genuinely exist — the first
     two read live out of the publishing engine, the rest out of this app's
     own posts. Analytics does not: reach, impressions, followers, likes,
     saves and profile visits exist nowhere in the product, and `engagement`
     is only ever typed in by hand. That tab says what's missing instead of
     charting invented numbers.

     Brand voice isn't a tab. It's one form in Settings, linked to from the
     tab bar, because two places to edit a brand voice is worse than one
     place in the wrong spot.
  ====================================================================== */
  var TABS = [
    { id: "overview", label: "Overview" },
    { id: "inbox", label: "Messages" },
    { id: "studio", label: "Studio" },
    { id: "calendar", label: "Calendar" },
    { id: "queue", label: "Queue" },
    { id: "analytics", label: "Analytics" },
  ];

  /* The platforms' own marks — the real brand glyphs, filled, not the
     line-art approximations this page shipped with. Instagram, Facebook,
     TikTok and YouTube are lifted verbatim from simple-icons 16.40.0;
     LinkedIn was dropped from that package over trademark policy, so its
     mark is the standard 24x24 brand path. app.js keeps HL.PLAT_ICONS for
     everyone else — this file draws its own and doesn't reach across. */
  var SOC_ICONS = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>',
  };

  var SOC_PLATFORMS = [
    { id: "instagram", label: "Instagram" },
    { id: "facebook", label: "Facebook" },
    { id: "tiktok", label: "TikTok" },
    { id: "linkedin", label: "LinkedIn" },
    { id: "youtube", label: "YouTube" },
  ];

  /** One platform mark. Live wears the platform's own colour behind a white
      glyph — Instagram gets its real gradient — and dormant stays grey, so
      colour still only ever means "this is genuinely on". */
  function socMark(platform, live, size) {
    var el = HL.el("span", "soc-mark " + platform + (live ? " live" : "") + (size ? " " + size : ""));
    el.innerHTML = SOC_ICONS[platform] || "";
    return el;
  }

  function markHTML(platform, live) {
    return '<span class="soc-mark ' + HL.esc(platform) + (live ? " live" : "") + '">' +
      (SOC_ICONS[platform] || "") + "</span>";
  }

  function tabFromHash() {
    var m = (location.hash.split("?")[1] || "").match(/tab=([a-z]+)/);
    var id = m ? m[1] : "overview";
    return TABS.some(function (t) { return t.id === id; }) ? id : "overview";
  }

  function fmtDay(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) +
      " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function countBy(posts, status) {
    return posts.filter(function (p) { return p.status === status; }).length;
  }

  function futureScheduled(posts) {
    var now = Date.now();
    return posts.filter(function (p) {
      return p.status === "scheduled" && new Date(p.scheduledAt).getTime() > now;
    }).sort(function (a, b) { return new Date(a.scheduledAt) - new Date(b.scheduledAt); });
  }

  /* The one thing most worth saying, or nothing at all. This was a list of
     five sentences; four of them were restating what the numbers above
     already showed. One line that needs acting on is worth more. */
  function topAlert(posts, profile) {
    var failed = countBy(posts, "failed");
    if (failed) return { tone: "bad", tab: "queue",
      text: failed + (failed > 1 ? " posts failed" : " post failed") + " to publish" };
    var drafts = countBy(posts, "draft");
    if (drafts) return { tone: "warn", tab: "queue",
      text: drafts + (drafts > 1 ? " drafts need" : " draft needs") + " your approval" };
    if (!profile.configured) return { tone: "warn", go: "#/settings",
      text: "Sage hasn't learned your business yet" };
    return null;
  }

  /* ---- THE CHECKLIST ----
     Sits on every tab so there's always a next thing to do. It's GET
     /api/setup (server.js:1624), where every tick is computed from real
     account state — a step goes green because the website really was read,
     an account really is linked, a post really is scheduled. Nothing here
     can be ticked by pretending, and the page never invents a step. */
  var setupCache = null;

  /* `expand` is only true on Overview. The checklist belongs on every tab,
     but opened on all six it pushed the actual work below the fold — on
     Studio you couldn't see the composer. Everywhere else it stays as the
     one-line bar with the progress ring, and opens on click. */
  function buildChecklist(go, expand) {
    var box = HL.el("section", "ck");
    // Hidden, not removed: on a repaint this node hasn't been appended yet,
    // so remove() would be a no-op and leave an empty bordered box behind.
    box.hidden = true;
    if (setupCache) { paintCk(box, setupCache, go, expand); return box; }
    HL.api("/api/setup")
      .then(function (d) { setupCache = d; paintCk(box, d, go, expand); })
      .catch(function () { box.hidden = true; });
    return box;
  }

  // Which part of the app each step belongs to. A step that lands on Social
  // switches tab instead of reloading the route.
  var CK_TAB = { content: "queue" };

  function paintCk(box, d, go, expand) {
    box.innerHTML = "";
    // `applies` is false on the HarperLinks HQ account — the server's rule
    // that the team isn't onboarding itself. Honoured rather than overridden.
    if (!d || !d.ok || !d.applies || d.dismissed) { box.hidden = true; return; }
    var steps = d.steps || [];
    if (!steps.length) { box.hidden = true; return; }
    box.hidden = false;

    var head = HL.el("button", "ck-head");
    head.type = "button";
    var pct = Math.round((d.done / d.total) * 100);
    head.innerHTML =
      '<span class="ck-ring" style="--p:' + pct + '"><b>' + d.done + "/" + d.total + "</b></span>" +
      '<span class="ck-ht"><b>' + (d.complete ? "You're all set up" : "Finish setting up") + "</b>" +
      "<span>" + (d.complete ? "Every step is done" : (d.total - d.done) + " left") + "</span></span>" +
      '<span class="ck-chev">▾</span>';
    box.appendChild(head);

    var list = HL.el("div", "ck-list");
    steps.forEach(function (s) {
      var row = HL.el("div", "ck-row" + (s.done ? " done" : ""));
      var tick = HL.el("span", "ck-tick");
      tick.innerHTML = s.done
        ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
        : "";
      row.appendChild(tick);
      var t = HL.el("div", "ck-t");
      t.appendChild(HL.el("b", null, s.title));
      if (s.detail) t.appendChild(HL.el("span", "ck-d", s.detail));
      row.appendChild(t);
      if (!s.done && s.cta) {
        var b = HL.el("button", "btn ghost sm", s.cta);
        b.type = "button";
        b.addEventListener("click", function (e) {
          e.stopPropagation();
          if (s.page === "social" && CK_TAB[s.id]) go(CK_TAB[s.id]);
          else location.hash = "#/" + s.page;
        });
        row.appendChild(b);
      }
      list.appendChild(row);
    });
    box.appendChild(list);

    if (expand && !d.complete) box.classList.add("open");
    head.addEventListener("click", function () { box.classList.toggle("open"); });
  }

  /* ---- ACCOUNTS ----
     Drawn from /api/integrations, which asks GoHighLevel live and comes back
     with the real account names. /api/connections was the easier call and the
     wrong one: it reads a cache that can say "connected" long after an account
     has gone, and it only keeps platform names, never whose account it is. */
  function socialRows(integrations) {
    var byId = {};
    (integrations || []).forEach(function (it) {
      if (it.group === "social") byId[it.id] = it;
    });
    return SOC_PLATFORMS.map(function (p) {
      var it = byId[p.id] || {};
      return {
        id: p.id,
        label: p.label,
        connected: !!it.connected,
        connectable: !!it.connectable,
        accounts: it.accounts || [],
        how: it.how || "",
        desc: it.desc || "",
      };
    });
  }

  /* The three steps that actually happen, drawn rather than described. This
     is the real flow in public/pages.js: the platform's own sign-in, its
     consent screen, then picking which page or channel to post to. It is a
     diagram and not a screenshot on purpose — a screenshot of Instagram's
     login goes stale the week they restyle it, and a stale one teaches the
     wrong thing. */
  function connectDiagram() {
    var wrap = HL.el("div", "cg-dia");
    wrap.innerHTML =
      '<svg class="cg-svg" viewBox="0 0 420 108" role="img" aria-label="Three steps: sign in on the platform, tap authorise, then choose which page to post to">' +
      /* 1 — sign in */
      '<g><rect x="1" y="1" width="112" height="72" rx="9"/><path d="M1 14h112"/>' +
      '<circle class="cg-dot" cx="9" cy="7.5" r="1.7"/><circle class="cg-dot" cx="15" cy="7.5" r="1.7"/>' +
      '<rect class="cg-field" x="16" y="26" width="82" height="9" rx="4.5"/>' +
      '<rect class="cg-field" x="16" y="40" width="82" height="9" rx="4.5"/>' +
      '<rect class="cg-cta" x="16" y="56" width="38" height="11" rx="5.5"/></g>' +
      '<path class="cg-arrow" d="M122 37h22m0 0l-5-4m5 4l-5 4"/>' +
      /* 2 — authorise */
      '<g><rect x="154" y="1" width="112" height="72" rx="9"/><path d="M154 14h112"/>' +
      '<circle class="cg-dot" cx="162" cy="7.5" r="1.7"/>' +
      '<circle class="cg-tick-ring" cx="210" cy="36" r="13"/>' +
      '<path class="cg-tick" d="M204.5 36l4 4 7.5-8"/>' +
      '<rect class="cg-cta" x="191" y="58" width="38" height="11" rx="5.5"/></g>' +
      '<path class="cg-arrow" d="M275 37h22m0 0l-5-4m5 4l-5 4"/>' +
      /* 3 — pick the page */
      '<g><rect x="307" y="1" width="112" height="72" rx="9"/><path d="M307 14h112"/>' +
      '<circle class="cg-dot" cx="315" cy="7.5" r="1.7"/>' +
      '<rect class="cg-row" x="318" y="23" width="90" height="12" rx="6"/>' +
      '<rect class="cg-sel" x="318" y="39" width="90" height="12" rx="6"/>' +
      '<rect class="cg-row" x="318" y="55" width="90" height="12" rx="6"/></g>' +
      '<text x="57" y="92" text-anchor="middle">Sign in</text>' +
      '<text x="210" y="92" text-anchor="middle">Authorise</text>' +
      '<text x="363" y="92" text-anchor="middle">Pick the page</text>' +
      "</svg>";
    return wrap;
  }

  /** One platform, up close: what's connected, or what to do about it. */
  function accountSheet(row) {
    var body = HL.el("div", "cg");

    // The modal's own title already says which platform this is, so the
    // header carries the state and what the platform is for instead.
    var head = HL.el("div", "cg-head");
    head.appendChild(socMark(row.id, row.connected));
    var ht = HL.el("div");
    ht.appendChild(HL.el("b", null,
      row.connected ? "Connected" : row.connectable ? "Not connected" : "Unavailable"));
    if (row.desc) ht.appendChild(HL.el("span", "cg-sub", row.desc));
    head.appendChild(ht);
    body.appendChild(head);

    if (row.connected) {
      var live = HL.el("div", "cg-live");
      row.accounts.forEach(function (a) {
        var r = HL.el("div", "cg-acct");
        r.appendChild(HL.el("span", "cg-dotok"));
        r.appendChild(HL.el("span", "cg-acct-n", a.name || "Unnamed account"));
        live.appendChild(r);
      });
      if (!row.accounts.length) live.appendChild(HL.el("span", "fine", "Connected, but the engine didn't name the account."));
      body.appendChild(live);
      var mg = HL.el("button", "btn ghost sm", "Manage in Connections");
      mg.type = "button";
      mg.addEventListener("click", function () { HL.closeModal(); location.hash = "#/integrations"; });
      body.appendChild(mg);
      return body;
    }

    body.appendChild(connectDiagram());

    if (row.connectable) {
      body.appendChild(HL.el("p", "cg-note", "No password is shared with HarperLinks."));
      var go = HL.el("button", "btn", "Connect " + row.label);
      go.type = "button";
      // The working OAuth lives on the Connections page. A second copy of a
      // popup-plus-postMessage handshake is a second thing to keep correct,
      // so this hands over rather than forks it.
      go.addEventListener("click", function () { HL.closeModal(); location.hash = "#/integrations"; });
      body.appendChild(go);
    } else {
      // `how` is the server's own sentence about why it can't finish. The two
      // socialplanner OAuth scopes are the usual reason and they're ours to
      // fix, so there is deliberately no button here to press.
      var blocked = HL.el("div", "cg-blocked");
      blocked.appendChild(HL.el("span", "cg-dotwarn"));
      blocked.appendChild(HL.el("span", null, row.how || "This can't be connected yet."));
      body.appendChild(blocked);
    }
    return body;
  }

  function buildAccountStrip(rows) {
    var sec = HL.el("section", "soc-sec soc-accts");
    var h = HL.el("div", "soc-accts-h");
    h.appendChild(HL.el("h3", "soc-h", "Accounts"));
    var n = rows.filter(function (r) { return r.connected; }).length;
    h.appendChild(HL.el("span", "soc-count", n + " of " + rows.length + " live"));
    sec.appendChild(h);

    var strip = HL.el("div", "acct-strip");
    rows.forEach(function (r) {
      var card = HL.el("button", "acct " + r.id + (r.connected ? " on" : ""));
      card.type = "button";
      card.appendChild(socMark(r.id, r.connected));
      card.appendChild(HL.el("span", "acct-n", r.label));
      card.appendChild(HL.el("span", "acct-s",
        r.connected
          ? (r.accounts[0] && r.accounts[0].name) || "Connected"
          : r.connectable ? "Connect" : "Unavailable"));
      card.setAttribute("aria-label", r.label + " — " +
        (r.connected ? "connected" : "not connected, open setup"));
      card.addEventListener("click", function () {
        HL.modal(r.label, accountSheet(r));
      });
      strip.appendChild(card);
    });
    sec.appendChild(strip);

    if (!n) {
      var note = HL.el("button", "acct-cta");
      note.type = "button";
      note.innerHTML = '<span class="acct-cta-t">Nothing is connected — posts run as previews</span>' +
        '<span class="acct-cta-g">Set one up</span>';
      note.addEventListener("click", function () {
        var first = rows.filter(function (r) { return r.connectable; })[0] || rows[0];
        HL.modal(first.label, accountSheet(first));
      });
      sec.appendChild(note);
    }
    return sec;
  }

  /* ---- OVERVIEW ----
     Accounts first, because "is my Instagram actually on?" is the question
     people open this page with. Then three numbers, then the week. */
  function buildOverview(posts, profile, rows, go) {
    var root = HL.el("div", "soc-pane");
    root.appendChild(buildAccountStrip(rows));

    var alert = topAlert(posts, profile);
    if (alert) {
      var a = HL.el("button", "soc-alert " + alert.tone);
      a.type = "button";
      a.appendChild(HL.el("span", "soc-alert-d"));
      a.appendChild(HL.el("span", "soc-alert-t", alert.text));
      a.appendChild(HL.el("span", "soc-alert-g", "›"));
      a.addEventListener("click", function () {
        if (alert.tab) go(alert.tab); else location.hash = alert.go;
      });
      root.appendChild(a);
    }

    var next = futureScheduled(posts)[0];
    var stats = HL.el("div", "soc-stats");
    [
      { n: countBy(posts, "published"), l: "Published" },
      { n: countBy(posts, "scheduled"), l: "Scheduled",
        sub: next ? HL.fmtDay(next.scheduledAt) : null },
      { n: countBy(posts, "draft"), l: "Drafts" },
    ].forEach(function (s) {
      var c = HL.el("div", "soc-stat");
      c.appendChild(HL.el("b", null, String(s.n)));
      c.appendChild(HL.el("span", "soc-stat-l", s.l));
      if (s.sub) c.appendChild(HL.el("span", "soc-stat-s", s.sub));
      stats.appendChild(c);
    });
    root.appendChild(stats);

    var up = HL.el("section", "soc-sec");
    var uh = HL.el("div", "soc-accts-h");
    uh.appendChild(HL.el("h3", "soc-h", "Next up"));
    var next4 = futureScheduled(posts).slice(0, 4);
    if (next4.length) {
      var all = HL.el("button", "soc-link", "Calendar ›");
      all.type = "button";
      all.addEventListener("click", function () { go("calendar"); });
      uh.appendChild(all);
    }
    up.appendChild(uh);

    if (!next4.length) {
      var e1 = HL.el("div", "soc-empty");
      e1.appendChild(HL.el("span", "soc-empty-t", "Nothing scheduled"));
      var e1b = HL.el("button", "btn sm", "Write a post");
      e1b.addEventListener("click", function () { go("studio"); });
      e1.appendChild(e1b);
      up.appendChild(e1);
    } else {
      var list = HL.el("div", "soc-list");
      next4.forEach(function (p) {
        var row = HL.el("button", "soc-row");
        row.type = "button";
        row.appendChild(socMark(p.platform, true));
        var body = HL.el("div", "soc-rb");
        body.appendChild(HL.el("span", "soc-cap", (p.content || "").slice(0, 110)));
        body.appendChild(HL.el("span", "soc-when", fmtDay(p.scheduledAt)));
        row.appendChild(body);
        row.addEventListener("click", function () { postEditor(p, function () { go("overview"); }); });
        list.appendChild(row);
      });
      up.appendChild(list);
    }
    root.appendChild(up);
    return root;
  }

  /* ---- MESSAGES ----
     Real DMs out of /api/inbox: Instagram and Facebook conversations, plus
     SMS, WhatsApp and email on the same wire. It refuses on a shared
     GoHighLevel location — see src/inbox.js, where one business's messages
     can't be told from another's — and that refusal is shown as written
     rather than softened into an empty list. */
  var CHAN_LABEL = {
    instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp",
    sms: "SMS", email: "Email", webchat: "Web chat", call: "Call",
    google: "Google", review: "Review",
  };

  function chanMark(channel) {
    if (SOC_ICONS[channel]) return socMark(channel, true);
    var el = HL.el("span", "soc-mark chan");
    el.textContent = (CHAN_LABEL[channel] || channel || "?").slice(0, 2);
    return el;
  }

  function threadSheet(conv, canReply) {
    var body = HL.el("div", "dm");
    var log = HL.el("div", "dm-log");
    log.appendChild(HL.el("span", "fine", "Loading…"));
    body.appendChild(log);

    HL.api("/api/inbox/" + encodeURIComponent(conv.id)).then(function (out) {
      log.innerHTML = "";
      if (!out.ok) { log.appendChild(HL.el("span", "fine", out.message || "Couldn't open that.")); return; }
      if (!(out.messages || []).length) { log.appendChild(HL.el("span", "fine", "No messages in this thread.")); return; }
      out.messages.forEach(function (m) {
        var b = HL.el("div", "dm-msg " + (m.inbound ? "in" : "out"));
        if (m.call) {
          b.classList.add("dm-call");
          b.textContent = "Call — " + m.call.status +
            (m.call.seconds ? " (" + m.call.seconds + "s)" : "");
        } else {
          b.textContent = m.body || "(no text)";
        }
        log.appendChild(b);
      });
      log.scrollTop = log.scrollHeight;
    }).catch(function (e) {
      log.innerHTML = "";
      log.appendChild(HL.el("span", "fine", e.message || "Couldn't open that."));
    });

    if (canReply && conv.contactId) {
      var form = HL.el("form", "dm-send");
      var inp = HL.el("input", "input");
      inp.placeholder = "Reply on " + (CHAN_LABEL[conv.channel] || conv.channel) + "…";
      var send = HL.el("button", "btn sm", "Send");
      send.type = "submit";
      form.appendChild(inp);
      form.appendChild(send);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var text = inp.value.trim();
        if (!text) return;
        send.disabled = true;
        HL.post("/api/inbox/reply", { contactId: conv.contactId, channel: conv.channel, message: text })
          .then(function (out) {
            send.disabled = false;
            if (!out.ok) return HL.toast(out.error || "Couldn't send that", true);
            inp.value = "";
            var b = HL.el("div", "dm-msg out", text);
            log.appendChild(b);
            log.scrollTop = log.scrollHeight;
          })
          .catch(function (err) { send.disabled = false; HL.toast(err.message || "Couldn't send that", true); });
      });
      body.appendChild(form);
    } else {
      body.appendChild(HL.el("p", "fine", "Reading only — replying isn't permitted on this account yet."));
    }
    return body;
  }

  function buildInbox(rows) {
    var root = HL.el("div", "soc-pane");
    var sec = HL.el("section", "soc-sec");
    var h = HL.el("div", "soc-accts-h");
    h.appendChild(HL.el("h3", "soc-h", "Messages"));
    var count = HL.el("span", "soc-count", "");
    h.appendChild(count);
    sec.appendChild(h);
    var list = HL.el("div", "soc-list");
    list.appendChild(HL.el("div", "soc-empty", "Loading…"));
    sec.appendChild(list);
    root.appendChild(sec);

    HL.api("/api/inbox?limit=25").then(function (out) {
      list.innerHTML = "";
      if (!out.ok) {
        var box = HL.el("div", "soc-blocked");
        box.appendChild(HL.el("span", "cg-dotwarn"));
        var bt = HL.el("div");
        bt.appendChild(HL.el("span", "soc-blocked-t", out.message || "Messages aren't available yet."));
        box.appendChild(bt);
        if (out.reason === "no-engine") {
          var cb = HL.el("button", "btn sm", "Connect an account");
          cb.addEventListener("click", function () {
            var first = rows.filter(function (r) { return r.connectable; })[0] || rows[0];
            HL.modal(first.label, accountSheet(first));
          });
          box.appendChild(cb);
        }
        list.appendChild(box);
        return;
      }
      var convs = out.conversations || [];
      var unread = convs.reduce(function (s, c) { return s + (c.unread || 0); }, 0);
      count.textContent = unread ? unread + " unread" : convs.length + " conversations";
      if (!convs.length) {
        list.appendChild(HL.el("div", "soc-empty", "No messages yet"));
        return;
      }
      convs.forEach(function (c) {
        var row = HL.el("button", "soc-row dm-row" + (c.unread ? " unread" : ""));
        row.type = "button";
        row.appendChild(chanMark(c.channel));
        var body = HL.el("div", "soc-rb");
        var top = HL.el("div", "dm-top");
        top.appendChild(HL.el("span", "dm-name", c.name));
        top.appendChild(HL.el("span", "dm-chan", CHAN_LABEL[c.channel] || c.channel));
        body.appendChild(top);
        body.appendChild(HL.el("span", "soc-cap", (c.lastMessage || "").slice(0, 110) || "—"));
        row.appendChild(body);
        if (c.unread) row.appendChild(HL.el("span", "dm-badge", String(c.unread)));
        row.addEventListener("click", function () {
          HL.modal(c.name, threadSheet(c, out.canReply));
        });
        list.appendChild(row);
      });
    }).catch(function (e) {
      list.innerHTML = "";
      list.appendChild(HL.el("div", "soc-empty", e.message || "Couldn't load messages"));
    });
    return root;
  }

  /* ---- CONTENT STUDIO ---- */
  function buildStudio(profile, refresh) {
    var root = HL.el("div", "soc-pane studio");
    var left = HL.el("div", "studio-form");
    left.appendChild(HL.el("h3", "soc-h", "Create a post"));

    left.appendChild(HL.el("label", "fld-l", "Platform"));
    var picked = [];
    var plats = HL.el("div", "plat-pick");
    SOC_PLATFORMS.forEach(function (p) {
      var b = HL.el("button", "plat");
      b.type = "button";
      var mark = socMark(p.id, false);
      b.appendChild(mark);
      b.appendChild(HL.el("span", "plat-l", p.label));
      b.appendChild(HL.el("span", "plat-tick"));
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        var i = picked.indexOf(p.id);
        var on = i < 0;
        if (on) picked.push(p.id); else picked.splice(i, 1);
        b.classList.toggle("on", on);
        mark.classList.toggle("live", on);
        b.setAttribute("aria-pressed", String(on));
        paintPreview();
      });
      plats.appendChild(b);
    });
    left.appendChild(plats);

    left.appendChild(HL.el("label", "fld-l", "Caption"));
    var cap = document.createElement("textarea");
    cap.className = "input"; cap.rows = 7;
    cap.placeholder = "Write the post, or ask Sage below to draft it…";
    cap.addEventListener("input", paintPreview);
    left.appendChild(cap);

    left.appendChild(HL.el("label", "fld-l", "Hashtags"));
    var tags = HL.el("input", "input");
    tags.placeholder = "#perth #smallbusiness";
    tags.addEventListener("input", paintPreview);
    left.appendChild(tags);

    left.appendChild(HL.el("label", "fld-l", "Schedule for"));
    var when = HL.el("input", "input");
    when.type = "datetime-local";
    left.appendChild(when);

    function save(status) {
      var text = cap.value.trim();
      if (!picked.length) return HL.toast("Pick at least one platform", true);
      if (!text) return HL.toast("Write a caption first", true);
      if (status === "scheduled" && !when.value) return HL.toast("Pick a date and time", true);
      var hashtags = tags.value.split(/[\s,]+/).filter(Boolean);
      // One record per platform — that is how the queue, the calendar and
      // the publisher already model a post.
      var jobs = picked.map(function (pl) {
        var body = { platform: pl, content: text, hashtags: hashtags, status: status };
        if (status === "scheduled") body.scheduledFor = new Date(when.value).toISOString();
        return HL.post("/api/posts", body);
      });
      Promise.all(jobs).then(function () {
        HL.toast(picked.length + (picked.length > 1 ? " posts " : " post ") +
          (status === "scheduled" ? "scheduled" : "saved as drafts"));
        cap.value = ""; tags.value = ""; when.value = "";
        picked.length = 0;
        Array.prototype.forEach.call(plats.children, function (c) { c.classList.remove("on"); });
        paintPreview();
        refresh();
      }).catch(function (err) { HL.toast(err.message || "Couldn't save that", true); });
    }

    var acts = HL.el("div", "studio-acts");
    var draftB = HL.el("button", "btn ghost", "Save as draft");
    draftB.addEventListener("click", function () { save("draft"); });
    acts.appendChild(draftB);
    var schedB = HL.el("button", "btn", "Schedule");
    schedB.addEventListener("click", function () { save("scheduled"); });
    acts.appendChild(schedB);
    left.appendChild(acts);
    left.appendChild(HL.el("p", "fine",
      "Nothing publishes on its own, and only to a platform you've connected."));
    root.appendChild(left);

    var right = HL.el("div", "studio-prev");
    right.appendChild(HL.el("h3", "soc-h", "Preview"));
    var card = HL.el("div", "prev-card");
    right.appendChild(card);
    root.appendChild(right);

    function paintPreview() {
      card.innerHTML = "";
      var head = HL.el("div", "prev-head");
      head.appendChild(HL.el("span", "prev-av", (profile.name || "Y").charAt(0).toUpperCase()));
      var hw = HL.el("div", "prev-hw");
      hw.appendChild(HL.el("b", null, profile.name || "Your business"));
      hw.appendChild(HL.el("span", null, picked.length ? picked.join(" · ") : "pick a platform"));
      head.appendChild(hw);
      card.appendChild(head);
      var body = HL.el("p", "prev-body" + (cap.value.trim() ? "" : " dim"),
        cap.value.trim() || "Your caption appears here as you type.");
      card.appendChild(body);
      if (tags.value.trim()) card.appendChild(HL.el("p", "prev-tags", tags.value.trim()));
    }
    paintPreview();
    return root;
  }

  /* ---- ANALYTICS — honest about having nothing ---- */
  function buildAnalytics(posts) {
    var root = HL.el("div", "soc-pane");
    var box = HL.el("div", "empty-note");
    box.appendChild(HL.el("b", null, "No performance data yet"));
    box.appendChild(HL.el("p", null,
      "Reach, followers and engagement come from the platforms. Nothing sends them to us, so there is " +
      "nothing real to chart. It needs a connected account plus a sync that pulls performance back — " +
      "the sync isn't built."));
    var b = HL.el("button", "btn sm", "Connections");
    b.addEventListener("click", function () { location.hash = "#/integrations"; });
    box.appendChild(b);
    root.appendChild(box);

    var mine = HL.el("section", "soc-sec");
    mine.appendChild(HL.el("h3", "soc-h", "From our own records"));
    var grid = HL.el("div", "perf-grid");
    [["Posts written", posts.length], ["Published", countBy(posts, "published")],
     ["Scheduled ahead", countBy(posts, "scheduled")], ["Failed", countBy(posts, "failed")]]
      .forEach(function (r) {
        var c = HL.el("div", "perf");
        c.appendChild(HL.el("b", null, String(r[1])));
        c.appendChild(HL.el("span", null, r[0]));
        grid.appendChild(c);
      });
    mine.appendChild(grid);

    var kinds = {};
    posts.forEach(function (p) { if (p.kind) kinds[p.kind] = (kinds[p.kind] || 0) + 1; });
    var keys = Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a]; });
    if (keys.length) {
      mine.appendChild(HL.el("label", "fld-l", "Content mix"));
      var mix = HL.el("div", "soc-mix");
      keys.forEach(function (k) { mix.appendChild(HL.el("span", "perm", k + " · " + kinds[k])); });
      mine.appendChild(mix);
    }
    root.appendChild(mine);
    return root;
  }


  HL.pages.social = {
    title: "Social",
    render: function () {
      return Promise.all([
        HL.api("/api/posts"),
        HL.api("/api/profile"),
        // Live, and it names the accounts. /api/connections reads a cache that
        // can still say "connected" after an account is gone.
        HL.api("/api/integrations").catch(function () { return []; }),
      ]).then(function (res) {
        postsCache = res[0];
        var profile = res[1], rows = socialRows(res[2]);
        var root = HL.el("div", "soc");

        var head = HL.el("div", "soc-head");
        var ht = HL.el("div");
        ht.appendChild(HL.el("h2", null, "Social"));
        head.appendChild(ht);
        var mk = HL.el("button", "btn", "Create post");
        mk.addEventListener("click", function () { show("studio"); });
        head.appendChild(mk);
        root.appendChild(head);

        var nav = HL.el("div", "soc-tabs");
        root.appendChild(nav);
        var pane = HL.el("div");
        root.appendChild(pane);

        var current = tabFromHash();

        function refresh() {
          return HL.api("/api/posts").then(function (posts) { postsCache = posts; paint(current); });
        }

        function paint(id) {
          current = id;
          Array.prototype.forEach.call(nav.children, function (c) {
            c.classList.toggle("on", c.dataset.tab === id);
          });
          pane.innerHTML = "";
          // Same checklist on every tab — there is always a next thing to do.
          pane.appendChild(buildChecklist(show, id === "overview"));
          if (id === "overview") pane.appendChild(buildOverview(postsCache, profile, rows, show));
          else if (id === "inbox") pane.appendChild(buildInbox(rows));
          else if (id === "studio") pane.appendChild(buildStudio(profile, refresh));
          else if (id === "calendar") pane.appendChild(buildCalendar());
          else if (id === "queue") pane.appendChild(buildQueue(refresh));
          else if (id === "analytics") pane.appendChild(buildAnalytics(postsCache));
        }

        /* Tabs are real URLs so they stay linkable and the back button works.
           They move the URL with pushState, NOT by assigning location.hash.

           Assigning the hash fires `hashchange`, and app.js:941 answers that
           by running HL.navigate() — which empties #view, shows a skeleton,
           and calls this page's render() again from scratch. So one tab click
           was costing six API calls, a full teardown of the Sage chat and a
           re-fetch of its history, a skeleton flash, and then a second paint
           on top. Measured at ~1.15s and visibly janky.

           pushState moves the URL without firing hashchange, so the only work
           a tab click does is paint the pane. Back/forward still land here
           via popstate. */
        function show(id) {
          var want = "#/social" + (id === "overview" ? "" : "?tab=" + id);
          if (location.hash !== want) {
            try {
              history.pushState({ socTab: id }, "", want);
            } catch (e) {
              // No pushState (file://, ancient browser): fall back to the hash
              // and accept the re-render rather than losing the URL.
              suppress = true;
              location.hash = want;
            }
          }
          paint(id);
        }
        var suppress = false;
        function onRoute() {
          if (!document.body.contains(root)) {
            window.removeEventListener("hashchange", onRoute);
            window.removeEventListener("popstate", onRoute);
            return;
          }
          if (suppress) { suppress = false; return; }
          // Only ours to handle while the route is still Social; leaving the
          // page is the global router's job.
          if (location.hash.indexOf("#/social") !== 0) return;
          var t = tabFromHash();
          if (t !== current) paint(t);
        }
        window.addEventListener("hashchange", onRoute);
        window.addEventListener("popstate", onRoute);

        TABS.forEach(function (t) {
          var b = HL.el("button", "soc-tab", t.label);
          b.type = "button";
          b.dataset.tab = t.id;
          b.addEventListener("click", function () { show(t.id); });
          nav.appendChild(b);
        });

        // Brand voice is one form in Settings now, not a second copy here.
        // Styled as a link out, because pressing it leaves this page and a
        // tab that teleports you somewhere else is a trap.
        var bl = HL.el("button", "soc-tab out", "Brand voice ↗");
        bl.type = "button";
        bl.title = "Opens Settings → Business Profile";
        bl.addEventListener("click", function () { location.hash = "#/settings?s=profile"; });
        nav.appendChild(bl);

        paint(current);

        // Sage stays on every tab — she's the point of the section, not a
        // panel you have to go back to the Overview for.
        var sage = HL.el("section", "soc-sec soc-sage");
        sage.appendChild(HL.el("h3", "soc-h", "Sage"));
        sage.appendChild(HL.buildChat({
          employee: "social",
          greet: "I write posts in your brand voice and plan the week.",
          chips: ["Plan next week", "5 Instagram posts", "10 TikTok ideas"],
          placeholder: "Message Sage…",
          onWorkDone: refresh,
        }));
        root.appendChild(sage);

        return root;
      });
    },
  };
})();
