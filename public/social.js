/* Shared AI chat builder (with visible thinking steps) + the Social Media page. */
(function () {
  "use strict";
  var HL = window.HL;

  /* friendly labels for the bot's tool steps */
  HL.STEP_LABELS = {
    ingest_website: "Reading the website",
    read_link: "Opening the link",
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
    update_automation: "Updating the automation",
    delete_automation: "Deleting the automation",
    list_leads: "Looking up your customers",
    update_lead: "Updating the customer",
    list_appointments: "Checking your bookings",
    cancel_appointment: "Cancelling the booking",
    update_business_profile: "Saving to your business profile",
    get_website: "Checking your website",
    build_website: "Building the website",
    edit_website: "Editing the website",
    publish_website: "Running the security scan & publishing",
    get_website_html: "Reading the site's code",
    generate_image: "Designing the image",
    generate_photo: "Making the picture",
    generate_video: "Animating the video",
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

    /* What the owner typed is shown verbatim; what the bot wrote is rendered,
       because it writes markdown and this used to print the asterisks. */
    function addMsg(kind, text) {
      var el;
      if (kind === "bot") {
        el = HL.el("div", "msg bot md");
        el.innerHTML = HL.md(text);
      } else {
        el = HL.el("div", "msg " + kind);
        // dropped files and links travel inside the message; show them as chips
        if (kind === "user" && HL.fillSent) HL.fillSent(el, text); else el.textContent = text;
      }
      scroll.appendChild(el);
      scroll.scrollTop = scroll.scrollHeight;
      return el;
    }

    /* The reply arrives whole — the engine is a non-streaming call, so there
       is a single moment where a finished paragraph appears from nothing.
       Typing it out word by word is honest about that (the words are the
       real answer, already decided) and makes a long reply readable as it
       lands instead of as a wall.

       Word by word rather than character by character: characters look like
       a teletype and take far too long on a 600-word answer. The pace eases
       off as the message grows, so a short reply feels deliberate and a long
       one doesn't outstay its welcome.

       It is interruptible. The returned handle has finish(), which the stop
       button and a second send both call — nobody should have to watch an
       animation to get to their own conversation. */
    var typingNow = null;

    /* Types the reply out, then renders it.

       The bot writes markdown. Typing the raw text meant watching ** and -
       arrive one word at a time, so what gets typed is HL.mdPlain — the same
       words with the markers removed and the lines kept — and the finished
       markup is swapped in at the end. The words don't move when it
       resolves; the bold simply becomes bold. */
    function typeMsg(raw) {
      if (typingNow) typingNow.finish();
      var html = HL.md(raw);
      var text = HL.mdPlain(raw);
      var el = HL.el("div", "msg bot typing");
      scroll.appendChild(el);

      function render() {
        el.className = "msg bot md";
        el.innerHTML = html;
      }

      var reduce = window.matchMedia
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // One chunk per word, keeping the whitespace so the text reflows
      // exactly as it would have if it had been set all at once.
      var parts = String(text).match(/\S+\s*/g) || [text];
      if (reduce || parts.length <= 1) {
        render();
        scroll.scrollTop = scroll.scrollHeight;
        return { finish: function () {} };
      }

      var i = 0, timer = null, done = false;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        render();
        scroll.scrollTop = scroll.scrollHeight;
        if (typingNow && typingNow.el === el) typingNow = null;
      }
      function step() {
        if (done) return;
        el.textContent += parts[i++];
        // follow the text down only while the reader is already at the
        // bottom, so scrolling up to re-read something isn't yanked back
        var atBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 60;
        if (atBottom) scroll.scrollTop = scroll.scrollHeight;
        if (i >= parts.length) { finish(); return; }
        // ~18 words/second at the start, easing toward ~45 for a long answer
        var pace = Math.max(22, 58 - parts.length * 0.35);
        // a beat at the end of a sentence, the way a person reads
        if (/[.!?]\s*$/.test(parts[i - 1])) pace += 180;
        timer = setTimeout(step, pace);
      }
      step();
      typingNow = { el: el, finish: finish };
      return typingNow;
    }

    /* The thread this panel is talking in. Stable (per employee, not per page
       load), so the conversation is still there after a refresh. */
    var thread = opts.thread || opts.employee || "main";

    var greetEl = null;
    if (opts.greet) {
      greetEl = HL.el("div", "msg bot md");
      greetEl.innerHTML = HL.md(opts.greet);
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
        el.innerHTML = '<div class="ac-top">' + HL.platMarkHTML(rec.platform, "pm-sm") +
          '<span class="ac-title">' + HL.esc(kind) + "</span></div>" +
          '<div class="ac-body"></div><div class="ac-meta"></div>';
        el.querySelector(".ac-body").textContent = rec.content + (rec.hashtags && rec.hashtags.length ? "\n" + rec.hashtags.map(function (h) { return "#" + h; }).join(" ") : "");
        var meta = el.querySelector(".ac-meta");
        meta.appendChild(HL.el("span", "pill-st " + rec.status, rec.status));
        if (action.heldForApproval) meta.appendChild(HL.el("span", "pill-st amber", "awaiting your approval"));
        if (rec.scheduledAt) meta.appendChild(HL.el("span", "q-when", HL.fmtWhen(rec.scheduledAt)));
        if (rec.isVideo && !rec.mediaFile) meta.appendChild(HL.el("span", "q-when", "video script"));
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
      // A picture or video the AI just made: show the thing itself, not a
      // sentence about it.
      if (action.type === "media" && action.media && action.media.file) {
        var md = action.media;
        var src = "/api/media/file/" + encodeURIComponent(md.file);
        el = HL.el("div", "action-card media-card");
        var vis;
        if (md.type === "video") {
          vis = document.createElement("video");
          vis.src = src; vis.controls = true; vis.playsInline = true; vis.muted = true; vis.loop = true;
          vis.autoplay = true;
        } else {
          vis = document.createElement("img");
          vis.src = src; vis.alt = md.headline || "Picture";
        }
        vis.className = "mc-vis" + (md.format === "story" ? " tall" : md.format === "wide" ? " wide" : "");
        el.appendChild(vis);
        var mt = HL.el("div", "mc-meta");
        mt.appendChild(HL.el("span", "mc-kind", md.type === "video"
          ? "Video · " + (md.seconds || "") + "s"
          : md.kind === "ai-photo" ? "AI picture" : "Graphic"));
        var dl = HL.el("a", "mc-dl", "Download");
        dl.href = src; dl.download = md.file;
        mt.appendChild(dl);
        el.appendChild(mt);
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
    function send(text, addressed, modelId, effortId, attachments) {
      if (sending || !text.trim()) return;
      // Asking the next question finishes the last answer instantly. Waiting
      // for an animation to catch up before you can read what it said is the
      // fastest way to make a nice effect annoying.
      if (typingNow) typingNow.finish();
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
        // ids the server already accepted and stored; the bytes never go
        // through this request
        attachments: (attachments && attachments.length) ? attachments : undefined,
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
        if (typingNow) typingNow.finish();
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
        if (out.reply) typeMsg(out.reply);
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

      var gotEvent = false;
      HL.stream("/api/chat/stream", payload, function (ev) {
        gotEvent = true;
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
          // once the server has started the turn, re-sending would run any
          // tools (publishing, sending, charging) a second time
          if (gotEvent) { fail("the connection dropped mid-answer. Check what was done before asking again."); return; }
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
      // An employee's own chat still takes photos and videos (the attach
      // row only), it just can't be re-addressed to someone else.
      sources: opts.employee ? HL.chatSources().slice(0, 1) : HL.chatSources(),
      commands: HL.chatCommands(),
      models: HL.chatModels(function () { if (panel._bar) panel._bar.modelsReady(); }),
      efforts: HL.chatEfforts(),
      onSend: function (text, meta) {
        send(text, meta && meta.employee, meta && meta.model, meta && meta.effort,
          meta && meta.attachments);
      },
      onStop: function () { if (panel._abort) panel._abort(); },
    });
    panel.appendChild(form);
    panel._bar = form;
    // drop a photo or video anywhere on the chat, not just on the text box
    if (form._dropZone) { form._dropZone(panel); panel.classList.add("pbar-droppable"); }
    panel._send = function (t) { send(t); };
    return panel;
  };

  /* The @ menu: the six employees, read from the server so the list can never
     drift from who actually exists. The array is returned now and filled in
     place when the fetch lands, so the menu picks it up without a rebuild. */
  var empCache = null;
  HL.chatSources = function () {
    /* The first row isn't an employee — it's the attach action, which is why
       the menu is "@" rather than "who". attach:true is what tells the
       prompt bar this row opens the file picker instead of addressing a
       turn to somebody. */
    var list = [{
      key: "files", name: "Photos & files", attach: true,
      description: "Up to four photos or videos a message",
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.8 1.8 0 0 1-2.5-2.5l7.4-7.4"/></svg>',
    }];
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

  function platIcon(p) {
    return '<div class="q-plat">' + HL.platMarkHTML(p, "pm-md") + "</div>";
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
            "<span>" + HL.esc((p.isVideo ? "" : "") + p.content.slice(0, 24)) + "</span>";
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

    var platform = HL.select(["instagram", "facebook", "tiktok"], post ? post.platform : "instagram");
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
      var improve = HL.el("button", "btn ghost sm", "Ask Sage to improve it");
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
    // Scheduled posts only go out while Sage is switched on. If she's off,
    // say so plainly and offer the switch, instead of a list of "scheduled"
    // posts whose time quietly passes.
    var waiting = visible.filter(function (p) { return p.status === "scheduled"; });
    if (waiting.length) {
      HL.api("/api/employees").then(function (emps) {
        var sage = (emps || []).filter(function (e) { return e.id === "social"; })[0];
        if (!sage || sage.enabled) return;
        var warn = HL.el("div", "q-warn");
        warn.appendChild(HL.el("span", null, "Sage is switched off, so " + waiting.length +
          (waiting.length === 1 ? " scheduled post won't" : " scheduled posts won't") + " go out until you turn her on."));
        var on = HL.el("button", "btn sm", "Turn on Sage");
        on.addEventListener("click", function () {
          on.disabled = true; on.textContent = "Turning on…";
          HL.post("/api/employees/social", { enabled: true }, "PATCH").then(function () {
            HL.toast("Sage is on. Due posts go out within 30 seconds.");
            warn.remove();
          }).catch(function (e) { on.disabled = false; on.textContent = "Turn on Sage"; HL.toast(e.message, true); });
        });
        warn.appendChild(on);
        body.insertBefore(warn, body.firstChild);
      }).catch(function () {});
    }
    var PAGE = 25, shown = 0;
    function renderSlice() {
      visible.slice(shown, shown + PAGE).forEach(renderItem);
      shown = Math.min(shown + PAGE, visible.length);
      if (moreBtn) {
        var left = visible.length - shown;
        moreBtn.textContent = "Show " + Math.min(PAGE, left) + " more · " + left + " still to come";
        moreBtn.hidden = left <= 0;
        moreBtn.style.display = left > 0 ? "" : "none";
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
      var overdue = p.status === "scheduled" && p.scheduledAt && new Date(p.scheduledAt) < Date.now() - 60000;
      var st = HL.el("span", "pill-st " + (overdue ? "amber" : p.status), overdue ? "waiting" : p.status);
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

     #/social?tab=overview | studio | calendar | queue | analytics | brand

     The split follows the data, not the diagram. Overview, Studio, Calendar,
     Queue and Brand all sit on records this app genuinely keeps, so they
     work. Analytics does not: reach, impressions, followers, likes, saves
     and profile visits exist nowhere in the product, and `engagement` is
     only ever typed in by hand. That tab says what's missing instead of
     charting invented numbers.
  ====================================================================== */
  var TABS = [
    { id: "overview", label: "Overview" },
    { id: "studio", label: "Content Studio" },
    { id: "calendar", label: "Calendar" },
    { id: "queue", label: "Publishing Queue" },
    { id: "analytics", label: "Analytics" },
    { id: "brand", label: "Brand Profile" },
  ];

  var SOC_PLATFORMS = [
    { id: "instagram", label: "Instagram", glyph: "IG" },
    { id: "facebook", label: "Facebook", glyph: "FB" },
    { id: "tiktok", label: "TikTok", glyph: "TT" },
    { id: "youtube", label: "YouTube", glyph: "YT" },
  ];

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

  /* Recommendations, every one derived from a real record. No "your audience
     may respond well to video" — we have no engagement data to say that. */
  function recommendations(posts, profile, conn) {
    var out = [];
    var soon = futureScheduled(posts).filter(function (p) {
      return new Date(p.scheduledAt).getTime() < Date.now() + 7 * 86400e3;
    });
    var drafts = countBy(posts, "draft");
    var failed = countBy(posts, "failed");

    if (!profile.configured) out.push({ tone: "warn",
      text: "Sage hasn't learned your business yet, so content comes out generic.",
      cta: "Fill in your brand profile", tab: "brand" });
    if (failed) out.push({ tone: "bad",
      text: failed + " post" + (failed > 1 ? "s" : "") + " failed to publish — each one records why.",
      cta: "Open the queue", tab: "queue" });
    if (drafts) out.push({ tone: "warn",
      text: drafts + " piece" + (drafts > 1 ? "s" : "") + " of content is waiting on your approval.",
      cta: "Review drafts", tab: "queue" });
    if (!soon.length) out.push({ tone: "",
      text: "Nothing is scheduled for the next seven days.",
      cta: "Write something", tab: "studio" });
    if (conn && (!conn.configured || !(conn.platforms || []).length)) out.push({ tone: "",
      text: "No social account is connected, so posts run as previews instead of going out.",
      cta: "Connect an account", go: "#/integrations" });
    if (!out.length) out.push({ tone: "ok",
      text: soon.length + " post" + (soon.length > 1 ? "s" : "") + " lined up this week and nothing waiting on you.",
      cta: "See the calendar", tab: "calendar" });
    return out;
  }

  /* ---- OVERVIEW ---- */
  function buildOverview(posts, profile, conn, go) {
    var root = HL.el("div", "soc-pane");
    var published = countBy(posts, "published");
    var previews = posts.filter(function (p) { return p.status === "published" && p.simulated; }).length;
    var scheduled = countBy(posts, "scheduled");
    var drafts = countBy(posts, "draft");
    var failed = countBy(posts, "failed");
    var next = futureScheduled(posts)[0];

    var kpi = HL.el("div", "soc-kpi");
    [
      { label: "Published", value: published, tone: "blue",
        note: published && previews === published ? "all previews — nothing connected" : "through the pipeline" },
      { label: "Scheduled", value: scheduled, tone: "violet",
        note: next ? "next " + fmtDay(next.scheduledAt) : "nothing queued" },
      { label: "Awaiting you", value: drafts, tone: drafts ? "warn" : "blue",
        note: drafts ? "won't go out until approved" : "nothing waiting" },
      { label: "Failed", value: failed, tone: failed ? "bad" : "blue",
        note: failed ? "each records a reason" : "none" },
    ].forEach(function (k) {
      var c = HL.el("div", "skpi " + k.tone);
      c.appendChild(HL.el("span", "skpi-l", k.label));
      c.appendChild(HL.el("b", null, String(k.value)));
      c.appendChild(HL.el("span", "skpi-n", k.note));
      kpi.appendChild(c);
    });
    root.appendChild(kpi);

    // Reach / engagement / followers have no source. One honest card beats
    // three fabricated ones.
    if (!conn || !conn.configured || !(conn.platforms || []).length) {
      var cn = HL.el("div", "soc-connect");
      var ct = HL.el("div");
      ct.appendChild(HL.el("b", null, "Reach, engagement and followers aren't tracked yet"));
      ct.appendChild(HL.el("p", null, "Those numbers come from the platforms. Nothing is connected, so they " +
        "don't exist — and a guess on your first screen is worse than a gap."));
      cn.appendChild(ct);
      var cb = HL.el("button", "btn sm", "Connect an account");
      cb.addEventListener("click", function () { location.hash = "#/integrations"; });
      cn.appendChild(cb);
      root.appendChild(cn);
    }

    var up = HL.el("section", "soc-sec");
    up.appendChild(HL.el("h3", "soc-h", "Upcoming content"));
    var next5 = futureScheduled(posts).slice(0, 5);
    if (!next5.length) {
      var e1 = HL.el("div", "empty-note");
      e1.appendChild(HL.el("b", null, "Your calendar is clear"));
      e1.appendChild(HL.el("p", null, "Let Sage plan your next week of content, or write one yourself in the Studio."));
      var e1b = HL.el("button", "btn sm", "Open Content Studio");
      e1b.addEventListener("click", function () { go("studio"); });
      e1.appendChild(e1b);
      up.appendChild(e1);
    } else {
      var list = HL.el("div", "soc-list");
      next5.forEach(function (p) {
        var row = HL.el("div", "soc-row");
        var pm = HL.el("span", "soc-plat " + (p.platform || ""));
        pm.innerHTML = HL.platMarkHTML(p.platform, "pm-md");
        row.appendChild(pm);
        var body = HL.el("div", "soc-rb");
        body.appendChild(HL.el("span", "soc-cap", (p.content || "").slice(0, 130)));
        body.appendChild(HL.el("span", "soc-when", fmtDay(p.scheduledAt)));
        row.appendChild(body);
        var ed = HL.el("button", "btn ghost sm", "Manage");
        ed.addEventListener("click", function () { go("queue"); });
        row.appendChild(ed);
        list.appendChild(row);
      });
      up.appendChild(list);
    }
    root.appendChild(up);

    var rec = HL.el("section", "soc-sec");
    rec.appendChild(HL.el("h3", "soc-h", "Sage recommends"));
    var rl = HL.el("div", "soc-list");
    recommendations(posts, profile, conn).forEach(function (r) {
      var row = HL.el("div", "soc-rec " + (r.tone || ""));
      row.appendChild(HL.el("span", "soc-rec-dot"));
      row.appendChild(HL.el("span", "soc-rec-t", r.text));
      var b = HL.el("button", "btn ghost sm", r.cta);
      b.addEventListener("click", function () { if (r.tab) go(r.tab); else location.hash = r.go; });
      row.appendChild(b);
      rl.appendChild(row);
    });
    rec.appendChild(rl);
    root.appendChild(rec);
    return root;
  }

  /* ---- CONTENT STUDIO ---- */
  function buildStudio(profile, refresh) {
    var root = HL.el("div", "soc-pane studio");
    var left = HL.el("div", "studio-form");

    // Make a picture or a video: a short form, then Sage does it in the chat
    // below, where it shows up when it's ready.
    var mk = HL.el("div", "studio-make");
    [["picture", "Create a picture", "Real-looking AI picture, with words on it if you like"],
     ["video", "Create a video", "Motion-graphics video, Apple style"]].forEach(function (k) {
      var b = HL.el("button", "studio-make-b");
      b.type = "button";
      b.innerHTML = '<span class="smb-ic">' + (k[0] === "video"
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/></svg>') +
        '</span><span class="smb-t"><b></b><i></i></span>';
      b.querySelector("b").textContent = k[1];
      b.querySelector("i").textContent = k[2];
      b.addEventListener("click", function () { makeDialog(k[0]); });
      mk.appendChild(b);
    });
    left.appendChild(mk);

    function makeDialog(kind) {
      var body = HL.el("div", "conn-body make-body");
      body.appendChild(HL.el("label", "fld-l", kind === "video" ? "What's the video about?" : "What should the picture show?"));
      var what = document.createElement("textarea");
      what.className = "input"; what.rows = 4;
      what.placeholder = kind === "video"
        ? "e.g. Our weekend service special: free safety check, same-day turnaround, book online"
        : "e.g. A freshly serviced motorbike in a clean workshop, morning light";
      body.appendChild(what);
      var words = null;
      if (kind === "picture") {
        body.appendChild(HL.el("label", "fld-l", "Words on the picture (optional)"));
        words = HL.el("input", "input");
        words.placeholder = "e.g. Weekend service, sorted.";
        body.appendChild(words);
      }
      body.appendChild(HL.el("label", "fld-l", "Shape"));
      var shapeSel = document.createElement("select");
      shapeSel.className = "input";
      [["story", "Tall: Reels, TikTok, Stories"], ["square", "Square: feed post"], ["wide", "Wide: YouTube"]].forEach(function (o) {
        var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; shapeSel.appendChild(op);
      });
      if (kind === "picture") shapeSel.value = "square";
      body.appendChild(shapeSel);
      var themeSel = null;
      if (kind === "video") {
        body.appendChild(HL.el("label", "fld-l", "Look"));
        themeSel = document.createElement("select");
        themeSel.className = "input";
        [["light", "Light"], ["dark", "Dark"]].forEach(function (o) {
          var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; themeSel.appendChild(op);
        });
        body.appendChild(themeSel);
      }
      setTimeout(function () { what.focus(); }, 50);
      HL.modal(kind === "video" ? "Create a video" : "Create a picture", body, function () {
        var w = what.value.trim();
        if (!w) return Promise.reject(new Error("Describe what you want first."));
        var msg = kind === "video"
          ? "Make a " + (themeSel.value) + " motion-graphics video (" + shapeSel.value + " shape) about: " + w
          : "Make an AI picture (" + shapeSel.value + " shape) of: " + w +
            (words.value.trim() ? '. Put these words on it: "' + words.value.trim() + '"' : "");
        var chat = HL._sageChat;
        if (!chat || !chat._send) return Promise.reject(new Error("Sage's chat isn't loaded yet."));
        chat._send(msg);
        setTimeout(function () { chat.scrollIntoView({ behavior: "smooth", block: "end" }); }, 120);
        return Promise.resolve();
      }, "Create");
    }

    left.appendChild(HL.el("h3", "soc-h", "Create a post"));

    left.appendChild(HL.el("label", "fld-l", "Platform"));
    var picked = [];
    var plats = HL.el("div", "plat-pick");
    SOC_PLATFORMS.forEach(function (p) {
      var b = HL.el("button", "plat");
      b.type = "button";
      var g = HL.el("span", "plat-g " + p.id);
      g.innerHTML = HL.platMarkHTML(p.id, "pm-sm");
      b.appendChild(g);
      b.appendChild(document.createTextNode(p.label));
      b.addEventListener("click", function () {
        var i = picked.indexOf(p.id);
        if (i >= 0) { picked.splice(i, 1); b.classList.remove("on"); }
        else { picked.push(p.id); b.classList.add("on"); }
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
        var many = picked.length > 1;
        HL.toast(status === "scheduled"
          ? picked.length + (many ? " posts scheduled" : " post scheduled")
          : many ? picked.length + " posts saved as drafts" : "Post saved as a draft");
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
      "Nothing here publishes on its own. A scheduled post goes into the queue and only leaves it at the " +
      "time you set — and only to a platform you've actually connected."));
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
    box.appendChild(HL.el("b", null, "No performance data to show"));
    box.appendChild(HL.el("p", null,
      "Reach, impressions, followers, likes, comments, shares, saves, profile visits and link clicks all come " +
      "from the platforms. HarperLinks doesn't receive any of them, and nothing in the app stores them, so " +
      "there is nothing real to chart."));
    box.appendChild(HL.el("p", null,
      "Two things are needed: a connected account with read permission, and a sync that pulls performance " +
      "back in. The first is in Connections. The second isn't built yet — I'd rather say that than draw you " +
      "a graph of numbers I made up."));
    var b = HL.el("button", "btn sm", "Go to Connections");
    b.addEventListener("click", function () { location.hash = "#/integrations"; });
    box.appendChild(b);
    root.appendChild(box);

    var mine = HL.el("section", "soc-sec");
    mine.appendChild(HL.el("h3", "soc-h", "What we can tell you"));
    mine.appendChild(HL.el("p", "fine", "From HarperLinks' own publishing records, not from any platform."));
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

  /* ---- BRAND PROFILE — real, and saved ---- */
  HL.buildBrand = function (p, k) { return buildBrand(p, k); };
  function buildBrand(profile, knowledge) {
    var root = HL.el("div", "soc-pane");
    root.appendChild(HL.el("p", "fine",
      "Sage writes from this. It's saved to your account and used automatically, so you shouldn't have to " +
      "explain your business in the chat twice."));

    var form = HL.el("div", "brand-grid");
    var fields = [];
    function field(key, label, hint, kind, source, isList) {
      var wrap = HL.el("div", "fld" + (kind === "area" ? " wide" : ""));
      wrap.appendChild(HL.el("label", "fld-l", label));
      var el = kind === "area" ? document.createElement("textarea") : document.createElement("input");
      if (kind === "area") el.rows = 3;
      el.className = "input";
      var val = source[key];
      el.value = Array.isArray(val) ? val.join(", ") : (val == null ? "" : val);
      if (hint) el.placeholder = hint;
      wrap.appendChild(el);
      form.appendChild(wrap);
      fields.push({ key: key, el: el, list: !!isList, target: source === profile ? "p" : "k" });
    }
    function heading(t) { form.appendChild(HL.el("h4", "brand-h", t)); }

    heading("Business");
    field("name", "Business name", "Rosie's Florist", "text", profile);
    field("businessType", "Industry", "Florist", "text", profile);
    field("location", "Location", "Perth, WA", "text", profile);
    field("tagline", "Tagline", "Flowers that say it properly", "text", profile);
    field("services", "Products and services", "bouquets, weddings, same-day delivery", "text", profile, true);
    field("audience", "Target audience", "who you're actually selling to", "area", profile);

    heading("Voice");
    field("tone", "Brand voice", "warm, plain-spoken, never salesy", "area", profile);
    field("brandVoice", "Writing style notes", "short sentences, Australian spelling", "area", knowledge);
    field("keywords", "Words to lean on", "handmade, local, seasonal", "text", profile, true);

    heading("Detail Sage can quote");
    field("description", "Business description", "what you do, in a sentence or two", "area", knowledge);
    field("policies", "Policies", "refunds, delivery, cancellations", "area", knowledge);
    field("locations", "Locations", "where you operate", "area", knowledge);
    root.appendChild(form);

    var bar = HL.el("div", "brand-bar");
    var saveB = HL.el("button", "btn", "Save brand profile");
    saveB.addEventListener("click", function () {
      var p = {}, k = {};
      fields.forEach(function (f) {
        var v = f.el.value;
        var out = f.list ? v.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : v.trim();
        (f.target === "p" ? p : k)[f.key] = out;
      });
      saveB.disabled = true; saveB.textContent = "Saving…";
      Promise.all([HL.post("/api/profile", p, "PUT"), HL.post("/api/knowledge", k, "PUT")])
        .then(function () { HL.toast("Saved — Sage writes from this now"); })
        .catch(function (err) { HL.toast(err.message || "Couldn't save", true); })
        .then(function () { saveB.disabled = false; saveB.textContent = "Save brand profile"; });
    });
    bar.appendChild(saveB);
    if (profile.sourceUrl) {
      bar.appendChild(HL.el("span", "fine", "Last learned from " + profile.sourceUrl +
        (profile.ingestedAt ? " on " + new Date(profile.ingestedAt).toLocaleDateString() : "")));
    }
    root.appendChild(bar);
    return root;
  }

  // Replaced by the step-by-step creator in create.js (Dec 11). Kept for its
  // Brand Profile view (#/social?tab=brand) and as #/socialClassic.
  HL.pages.socialClassic = {
    title: "Social",
    render: function () {
      var only = HL._socialOnly; HL._socialOnly = null;
      return Promise.all([
        HL.api("/api/posts"),
        HL.api("/api/profile"),
        HL.api("/api/connections").catch(function () { return null; }),
        HL.api("/api/knowledge").catch(function () { return {}; }),
      ]).then(function (res) {
        postsCache = res[0];
        var profile = res[1], conn = res[2], knowledge = res[3];
        var root = HL.el("div", "soc");
        if (only === "brand") {
          var back = HL.el("a", "cr-link", "← Back to Social");
          back.href = "#/social";
          root.appendChild(back);
          var bh = HL.el("div", "soc-head");
          bh.appendChild(HL.el("h2", null, "Brand profile"));
          root.appendChild(bh);
          root.appendChild(buildBrand(profile, knowledge));
          return root;
        }
        // Dec 12: the drafts on their own ("Review" on Sage's card used to land
        // on a page with no drafts on it).
        if (only === "queue") {
          var qb = HL.el("a", "cr-link", "\u2190 Back to Social");
          qb.href = "#/social";
          root.appendChild(qb);
          var qh = HL.el("div", "soc-head");
          qh.appendChild(HL.el("h2", null, "Drafts"));
          root.appendChild(qh);
          var qpane = HL.el("div");
          root.appendChild(qpane);
          var qpaint = function () {
            return HL.api("/api/posts").then(function (posts) { postsCache = posts; qpane.innerHTML = ""; qpane.appendChild(buildQueue(qpaint)); });
          };
          qpane.appendChild(buildQueue(qpaint));
          return root;
        }

        var head = HL.el("div", "soc-head");
        var ht = HL.el("div");
        ht.appendChild(HL.el("h2", null, "Social Media"));
        ht.appendChild(HL.el("p", null, "Manage your content, campaigns and social presence with Sage."));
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
        // When a scheduled post's time comes, the publisher sends it within
        // 30s; re-read then so the page shows it went out without a reload.
        // Stops by itself once the page is left. Editing is never interrupted.
        var tick = setInterval(function () {
          if (!root.isConnected) return clearInterval(tick);
          if (document.hidden || current === "studio" || current === "brand") return;
          var open = Array.prototype.some.call(document.querySelectorAll(".modal-backdrop, .mc-scrim, .mx-ov, .pe"), function (el) {
            var cs = getComputedStyle(el);
            return el.getClientRects().length && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
          });
          if (open) return;
          var due = postsCache.some(function (p) {
            return p.status === "scheduled" && p.scheduledAt && new Date(p.scheduledAt) <= Date.now();
          });
          if (!due) return;
          HL.api("/api/posts").then(function (posts) {
            var changed = JSON.stringify(posts.map(function (p) { return p.id + p.status; })) !==
              JSON.stringify(postsCache.map(function (p) { return p.id + p.status; }));
            postsCache = posts;
            if (changed) paint(current);
          }).catch(function () {});
        }, 15000);

        function paint(id) {
          current = id;
          Array.prototype.forEach.call(nav.children, function (c) {
            c.classList.toggle("on", c.dataset.tab === id);
          });
          pane.innerHTML = "";
          if (id === "overview") pane.appendChild(buildOverview(postsCache, profile, conn, show));
          else if (id === "studio") pane.appendChild(buildStudio(profile, refresh));
          else if (id === "calendar") pane.appendChild(buildCalendar());
          else if (id === "queue") pane.appendChild(buildQueue(refresh));
          else if (id === "analytics") pane.appendChild(buildAnalytics(postsCache));
          else if (id === "brand") pane.appendChild(buildBrand(profile, knowledge));
        }

        // Tabs are real URLs so they're linkable and the back button works.
        // Painting directly as well as setting the hash keeps it instant —
        // the router re-renders the page on hashchange, which would also
        // work, but would rebuild the chat below and lose the scroll.
        function show(id) {
          var want = "#/social" + (id === "overview" ? "" : "?tab=" + id);
          if (location.hash !== want) {
            suppress = true;
            location.hash = want;
          }
          paint(id);
        }
        var suppress = false;
        window.addEventListener("hashchange", function onHash() {
          if (!root.isConnected) return;   // parked by the router; it may come back, so keep listening
          if (suppress) { suppress = false; return; }
          var t = tabFromHash();
          if (t !== current) paint(t);
        });

        TABS.forEach(function (t) {
          var b = HL.el("button", "soc-tab", t.label);
          b.type = "button";
          b.dataset.tab = t.id;
          b.addEventListener("click", function () { show(t.id); });
          nav.appendChild(b);
        });

        paint(current);

        // Sage stays on every tab — she's the point of the section, not a
        // panel you have to go back to the Overview for.
        var sage = HL.el("section", "soc-sec soc-sage");
        sage.appendChild(HL.el("h3", "soc-h", "Sage — your social media manager"));
        sage.appendChild(HL._sageChat = HL.buildChat({
          employee: "social",
          greet: "G'day! I write posts and video scripts in your brand voice, plan the week and run the calendar.",
          chips: [
            "Create my content plan for next week",
            "Give me 10 viral TikTok ideas",
            "Write 5 Instagram posts",
            "Create a promotional campaign",
            "Help me grow my audience",
          ],
          placeholder: "Message Sage…",
          onWorkDone: refresh,
        }));
        root.appendChild(sage);

        return root;
      });
    },
  };
})();
