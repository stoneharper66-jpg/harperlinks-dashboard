/* HarperLinks — ports of two React Bits components: StatusMark and PromptBar.
   Ported rather than installed: this frontend has no bundler and no React, so
   the originals can't run here. The geometry, the timings and the behaviour
   are the components'; only the implementation is plain DOM.

   What was deliberately left out of PromptBar, and why — the rule on this
   product is that a control either changes behaviour or it doesn't ship:

     attachments    /api/chat/stream takes a string. There is no upload path.
     mic            no speech-to-text anywhere in the product.

   What stayed is real: the @ menu routes the turn to one of the six employees
   (src/guard.js enforces what that employee may do), the model picker chooses
   which Claude model runs the turn, the effort slider sets how hard it works
   it — both read from src/models.js, which also owns the per-model and
   per-effort price and which models accept `effort` at all — the / menu
   writes a real instruction into the draft, and Stop aborts the stream. */
(function () {
  "use strict";
  var HL = window.HL;
  var SVGNS = "http://www.w3.org/2000/svg";

  /* ================= StatusMark =========================================
     A ring that morphs between five states. Idle it's a dashed circle; running
     the dashes fuse into a spinning arc; done or failed it closes into a solid
     ring and draws a check or a cross.

     The dash maths is the component's: a ring of radius 10 - strokeWidth/2 in
     a 24 box, split into `dashes` periods, interpolating between an idle
     fraction of one period and a share of the whole circumference. Here it's
     done by swapping stroke-dasharray and letting CSS transition it, instead
     of driving a motion value per frame.
  ===================================================================== */
  var SM = { check: "M7.5 12.25 10.5 15.25 16.75 8.75", cross: "M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5" };

  function el(tag, cls) {
    var n = document.createElementNS(SVGNS, tag);
    if (cls) n.setAttribute("class", cls);
    return n;
  }

  /* statusMark({status,label,size,strokeWidth,dashes,arcLength})
     → element, with .set(status) and .setLabel(text). */
  HL.statusMark = function (o) {
    o = o || {};
    var size = o.size || 18, sw = o.strokeWidth || 2, dashes = o.dashes || 8;
    var arcLength = o.arcLength == null ? 0.68 : o.arcLength;
    var r = 10 - sw / 2;
    var C = 2 * Math.PI * r;
    var P = C / Math.max(1, dashes);
    var IDLE = 0.3;

    var root = HL.el("span", "smark" + (o.className ? " " + o.className : ""));
    root.style.setProperty("--sm-size", size + "px");
    root.style.setProperty("--sm-stroke", sw);
    if (o.fontSize) root.style.setProperty("--sm-font", o.fontSize + "px");

    var svg = el("svg", "smark-glyph");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("aria-hidden", "true");

    var track = el("circle", "smark-track");
    var ring = el("circle", "smark-ring");
    [track, ring].forEach(function (c) {
      c.setAttribute("cx", "12"); c.setAttribute("cy", "12"); c.setAttribute("r", r);
      c.setAttribute("transform", "rotate(-90 12 12)");
    });
    var check = el("path", "smark-check"); check.setAttribute("d", SM.check); check.setAttribute("pathLength", "1");
    var cross = el("path", "smark-cross"); cross.setAttribute("d", SM.cross); cross.setAttribute("pathLength", "1");
    svg.appendChild(track); svg.appendChild(ring); svg.appendChild(check); svg.appendChild(cross);
    root.appendChild(svg);

    var labelWrap = null, labelText = null;
    if (o.label != null) {
      labelWrap = HL.el("span", "smark-label");
      labelText = document.createTextNode(o.label);
      labelWrap.appendChild(labelText);
      labelWrap.appendChild(HL.el("span", "smark-strike"));
      root.appendChild(labelWrap);
    }

    // dash pair for each state: pending stays a dashed ring, running fuses
    // into one arc, finished closes the circle completely.
    function dashFor(status) {
      if (status === "running") return [arcLength * C, (1 - arcLength) * C];
      if (status === "done" || status === "failed") return [C, 0];
      return [IDLE * P, (1 - IDLE) * P];
    }
    function set(status) {
      root.dataset.status = status;
      var d = dashFor(status);
      ring.setAttribute("stroke-dasharray", Math.max(0, d[0]) + " " + Math.max(0, d[1]));
      root.setAttribute("aria-label", ({
        pending: "Pending", running: "In progress", done: "Completed",
        failed: "Failed", cancelled: "Cancelled",
      })[status] || status);
    }
    set(o.status || "pending");

    root.set = set;
    root.setLabel = function (t) { if (labelText) labelText.nodeValue = t; };
    return root;
  };

  /* ================= ThoughtLine ========================================
     The one-line "thinking" indicator an AI chat is expected to have: a
     sparkle, a breathing label that names what is happening right now, and
     on finish a settle into "Thought for 12s".

     Ported from the React Bits component's prop contract (working, steps,
     label, doneLabel, glyph, breathPeriod, breathDepth, settleDuration,
     settleBlur, collapsible, collapseOnSettle, showTimer, onSettle).

     Two things are deliberately not the component's defaults:

     - `steps` in the original is a fixed list the line cycles through on a
       timer. Here the steps arrive from the server as the tools actually
       start, so the line never claims to be doing something it isn't. A
       timer-driven fake would be the easiest thing in the world to write and
       would be a lie on every turn.
     - The timer is real elapsed wall-clock, not an estimate.

     The detailed step list is kept, collapsed behind the line. The default
     view is the single line; the rows with their tick/cross are one click
     away, because "which tools ran, and did they work" is the honest record
     and worth keeping.
  ===================================================================== */
  HL.thoughtLine = function (o) {
    o = o || {};
    var started = Date.now();
    var settled = false;

    var root = HL.el("div", "tline");
    root.style.setProperty("--tl-breath", (o.breathPeriod || 1.6) + "s");
    root.style.setProperty("--tl-depth", String(1 - (o.breathDepth == null ? 0.45 : o.breathDepth)));
    root.style.setProperty("--tl-settle", (o.settleDuration || 350) + "ms");
    root.style.setProperty("--tl-blur", (o.settleBlur == null ? 2 : o.settleBlur) + "px");
    if (o.fontSize) root.style.setProperty("--tl-font", o.fontSize + "px");

    var head = HL.el("button", "tline-head");
    head.type = "button";
    var glyph = HL.el("span", "tline-glyph");
    glyph.innerHTML = ICONS.spark;
    glyph.setAttribute("aria-hidden", "true");
    head.appendChild(glyph);

    var text = HL.el("span", "tline-text", o.label || "Thinking…");
    head.appendChild(text);

    var chev = HL.el("span", "tline-chev");
    chev.innerHTML = ICONS.chev;
    chev.hidden = true;
    head.appendChild(chev);
    root.appendChild(head);

    var body = HL.el("div", "tline-body");
    var list = HL.el("div", "tline-list");
    body.appendChild(list);
    root.appendChild(body);

    var hasRows = false;
    if (o.collapsible !== false) {
      head.addEventListener("click", function () {
        if (!hasRows) return;
        root.toggleAttribute("data-open");
      });
    }

    root.working = function (on) {
      root.toggleAttribute("data-working", on);
    };
    root.working(o.working !== false);

    // What is happening right now. Driven by real events, never a timer.
    root.step = function (label) { if (!settled) text.textContent = label; };

    root.addRow = function (el) {
      list.appendChild(el);
      if (!hasRows) { hasRows = true; chev.hidden = false; }
      return el;
    };

    /* Finish: blur-settle, swap to the elapsed time, collapse. Returns the
       seconds so the caller can log or display them. */
    root.settle = function (word) {
      if (settled) return 0;
      settled = true;
      var secs = Math.max(1, Math.round((Date.now() - started) / 1000));
      root.removeAttribute("data-working");
      root.setAttribute("data-settling", "");
      setTimeout(function () { root.removeAttribute("data-settling"); }, (o.settleDuration || 350) + 20);
      text.textContent = word || ((o.doneLabel || "Thought for") + " " +
        (o.showTimer === false ? "" : secs + "s")).trim();
      if (o.collapseOnSettle !== false) root.removeAttribute("data-open");
      if (o.onSettle) o.onSettle(secs);
      return secs;
    };

    root.seconds = function () { return Math.max(1, Math.round((Date.now() - started) / 1000)); };
    return root;
  };

  /* ================= PromptBar ==========================================
     The field, the tool bar under it, the menus above it, and the send tile
     whose arrow morphs into a stop square.
  ===================================================================== */
  var ARROW = [12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11];
  var SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
  var EASE = function (t) { // the component's cubic-bezier(.77,0,.175,1), close enough sampled
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  function pathAt(a, b, t) {
    var d = "";
    for (var i = 0; i < a.length; i += 2) {
      d += (i ? "L" : "M") + (a[i] + (b[i] - a[i]) * t).toFixed(2) + " " +
        (a[i + 1] + (b[i + 1] - a[i + 1]) * t).toFixed(2);
    }
    return d + "Z";
  }

  var ICONS = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    at: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6l1.7 4.7 4.7 1.7-4.7 1.7L12 15.4l-1.7-4.7L5.6 9l4.7-1.7z"/><path d="M18.4 14.8l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg>',
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.8 1.8 0 0 1-2.5-2.5l7.4-7.4"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  };

  /* promptBar({placeholder, placeholders, sources, commands, onSend, onStop})
     Returns the form element. `busy(bool)` flips the tile to a stop square. */
  HL.promptBar = function (o) {
    o = o || {};
    var form = HL.el("form", "pbar" + (o.className ? " " + o.className : ""));

    /* ---- menus, above the field ---- */
    var menu = HL.el("div", "pbar-menu");
    menu.hidden = true;
    var glow = HL.el("span", "pbar-glow");
    menu.appendChild(glow);
    form.appendChild(menu);

    var openKind = null, rows = [], cursor = 0, tokenStart = -1;

    function closeMenu() {
      if (!openKind) return;
      openKind = null; rows = []; menu.hidden = true;
      plus.removeAttribute("data-on");
    }

    function moveGlow(fresh) {
      var row = rows[cursor] && rows[cursor].el;
      if (!row) { glow.style.opacity = "0"; return; }
      if (fresh) glow.style.transition = "none";
      glow.style.top = row.offsetTop + "px";
      glow.style.height = row.offsetHeight + "px";
      glow.style.opacity = "1";
      if (fresh) { void glow.offsetHeight; glow.style.transition = ""; }
    }

    function openMenu(kind, query, start) {
      if (kind === "effort") return openEffort();
      var src = kind === "at" ? (o.sources || [])
        : kind === "model" ? (o.models || [])
        : (o.commands || []);
      var q = (query || "").toLowerCase();
      var list = kind === "model" ? src : src.filter(function (s) {
        return kind === "at"
          ? s.name.toLowerCase().indexOf(q) >= 0
          : s.name.replace(/^\//, "").toLowerCase().indexOf(q) === 0;
      });
      var fresh = openKind !== kind;
      openKind = kind; tokenStart = start; cursor = 0;
      // keep the glow, rebuild the rows
      Array.prototype.slice.call(menu.querySelectorAll(".pbar-row,.pbar-empty")).forEach(function (n) { n.remove(); });
      rows = list.map(function (item, i) {
        var b = HL.el("button", "pbar-row");
        b.type = "button";
        if (kind === "at" && item.icon) {
          var ic = HL.el("span", "pbar-row-ico");
          ic.innerHTML = item.icon;
          b.appendChild(ic);
        }
        b.appendChild(HL.el("span", "pbar-row-name", item.name));
        if (item.description) b.appendChild(HL.el("span", "pbar-row-desc", item.description));
        if (kind === "model") {
          b.appendChild(HL.el("span", "pbar-row-tag", item.tag || ""));
          var tick = HL.el("span", "pbar-row-check");
          tick.innerHTML = ICONS.tick;
          if (item.id === (model && model.id)) tick.setAttribute("data-on", "");
          b.appendChild(tick);
        }
        b.addEventListener("mousedown", function (e) { e.preventDefault(); });
        b.addEventListener("pointerenter", function () { cursor = i; paintCursor(); });
        b.addEventListener("click", function () { pick(item); });
        menu.appendChild(b);
        return { el: b, item: item };
      });
      if (!rows.length) menu.appendChild(HL.el("div", "pbar-empty", "No matches for “" + query + "”"));
      menu.hidden = false;
      menu.dataset.kind = kind;
      paintCursor(fresh);
    }

    function paintCursor(fresh) {
      rows.forEach(function (r, i) { r.el.toggleAttribute("data-on", i === cursor); });
      moveGlow(fresh);
    }

    function pick(item) {
      var head = tokenStart >= 0 ? input.value.slice(0, tokenStart) : input.value;
      if (openKind === "model") {
        setModel(item);
        closeMenu();
        input.focus();
        return;
      }
      if (openKind === "at" && item.attach) {
        // Not a person — the row that opens the file picker. The draft is
        // left exactly as it was, minus the "@" that opened the menu.
        input.value = head;
        closeMenu();
        pickFiles();
        input.focus();
        grow();
        sync();
        return;
      }
      if (openKind === "at") {
        // Addressing the turn is state, not text: the name goes on a chip and
        // the id is sent as `employee`. Writing "@Sage" into the draft would
        // only have put the word in the prompt.
        input.value = head;
        setWho(item);
      } else {
        input.value = head + (item.insert != null ? item.insert : item.name) + " ";
      }
      closeMenu();
      input.focus();
      grow();
      sync();
    }

    // @ or / at a word boundary opens the matching menu, exactly as the
    // component's parseToken does.
    function scanToken() {
      var m = /(^|\s)([@/])([\w-]*)$/.exec(input.value.slice(0, input.selectionStart));
      if (!m) { if (openKind !== "plus") closeMenu(); return; }
      openMenu(m[2] === "@" ? "at" : "slash", m[3], m.index + m[1].length);
    }

    /* ---- the field ---- */
    var field = HL.el("div", "pbar-field");
    // thumbnails sit inside the field, above the text — the picture is part
    // of the message you are writing, not a separate tray beside it
    var strip = HL.el("div", "pbar-strip");
    strip.hidden = true;
    field.appendChild(strip);
    var input = document.createElement("textarea");
    input.className = "pbar-input";
    input.rows = 1;
    input.setAttribute("aria-label", o.placeholder || "Ask anything");
    input.placeholder = o.placeholder || "Ask anything";
    field.appendChild(input);

    // cycle the suggested placeholders, as the old composer did
    if (o.placeholders && o.placeholders.length > 1) {
      var pi = 0;
      setInterval(function () {
        if (input.value || document.activeElement === input) return;
        pi = (pi + 1) % o.placeholders.length;
        input.placeholder = o.placeholders[pi];
      }, 4200);
    }

    var LINE = 22, MAXROWS = o.maxRows || 5;
    function grow() {
      // The PLACEHOLDER is measured by scrollHeight too. These placeholders
      // cycle and some are long, so on a narrow field they wrap to many lines
      // and the empty composer grows to its five-row maximum for no reason —
      // at width 0 it wraps to one character a line and reports 660px. Blank
      // it for the measurement and put it straight back.
      var ph = input.placeholder;
      input.placeholder = "";
      input.style.overflowY = "hidden";
      input.style.height = "0px";
      var max = LINE * MAXROWS;
      var need = input.scrollHeight;
      // never below one row, never above the cap
      var h = Math.max(LINE, Math.min(need, max));
      input.style.height = h + "px";
      input.style.overflowY = need > max ? "auto" : "hidden";
      input.placeholder = ph;
      // Publish the row count so the field can lay itself out. At one row the
      // controls sit beside the text on a single line; past that they drop
      // below it, which is the only arrangement that works once the text is
      // tall enough to push them off-centre. Stacking at ONE row is what made
      // the resting composer an 86px box with a sentence at the top and two
      // small controls stranded at the bottom.
      field.dataset.rows = Math.max(1, Math.round(h / LINE)) > 1 ? "many" : "1";
    }

    /* ---- the bar under the field ---- */
    var bar = HL.el("div", "pbar-bar");
    /* ---- attachments ----------------------------------------------------
       A real upload: the bytes go to POST /api/uploads, which identifies the
       file by its magic bytes and refuses anything that isn't an image the
       model can actually read. The composer holds the returned ids and sends
       them with the message. Nothing is stored optimistically — a thumbnail
       only appears once the server has taken the file, so what you see in
       the strip is what the model will get.

       Only built when the caller supplies onAttach or an attach: source. A
       paperclip on a chat that can't accept files is exactly the control
       that looks functional and isn't. */
    var attached = [];                 // [{id,name,mime}] accepted by the server
    /* `strip` is deliberately NOT initialised here. It is created with the
       field further up (line ~360) and `var` hoists, so re-declaring it with
       `= null` at this point ran AFTER that and quietly set it back to null —
       the upload succeeded, the server returned 200, and paintStrip() bailed
       on a null element, so no thumbnail ever appeared. */
    var fileInput = null;

    function canAttach() {
      return !!(o.onAttach || (o.sources || []).some(function (s) { return s.attach; }));
    }

    var reading = [];                  // [{key,preview,video}] still being read
    function paintStrip() {
      if (!strip) return;
      strip.innerHTML = "";
      strip.hidden = !attached.length && !reading.length;
      // Being read: the picture with a light sweeping over it, so it's clear
      // the AI is taking it in. It turns into a normal chip once the server
      // has it, which is the moment the AI can actually see it.
      reading.forEach(function (p) {
        var chip = HL.el("span", "pbar-att is-reading" + (p.video ? " is-video" : ""));
        if (p.preview) { var pi = HL.el("img"); pi.src = p.preview; pi.alt = ""; chip.appendChild(pi); }
        chip.appendChild(HL.el("i", "pbar-scan"));
        chip.appendChild(HL.el("b", "pbar-read-t", p.video ? "Watching" : "Reading"));
        strip.appendChild(chip);
      });
      attached.forEach(function (a) {
        var chip = HL.el("span", "pbar-att" + (a.fresh ? " is-read" : "") + (a.video ? " is-video" : ""));
        a.fresh = false;
        var img = HL.el("img");
        img.src = "/api/uploads/" + a.id;
        img.alt = a.name;
        chip.appendChild(img);
        if (a.video) chip.appendChild(HL.el("b", "pbar-vid", "\u25B6"));
        var x = HL.el("button", "pbar-att-x");
        x.type = "button";
        x.innerHTML = "&times;";
        x.setAttribute("aria-label", "Remove " + a.name);
        x.addEventListener("click", function (ev) {
          ev.preventDefault();
          attached = attached.filter(function (p) { return p.id !== a.id; });
          paintStrip(); sync();
        });
        chip.appendChild(x);
        strip.appendChild(chip);
      });
      sync();
    }

    /* Images go up as they are (shrunk first if they're over the size the
       server takes). A video can't be sent to the AI, so four stills from
       across it are laid out on one picture with their timestamps — that's
       one attachment, and the AI reads it left to right like a storyboard. */
    var MAX_UP = 5.5 * 1024 * 1024;
    function loadImg(src) {
      return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; });
    }
    function toJpeg(canvas) {
      return new Promise(function (ok) { canvas.toBlob(ok, "image/jpeg", 0.86); });
    }
    function shrink(file) {
      if (file.size <= MAX_UP && file.type !== "image/heic") return Promise.resolve(file);
      var url = URL.createObjectURL(file);
      return loadImg(url).then(function (img) {
        var k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        return toJpeg(c);
      });
    }
    function clock(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ":" + ("0" + (t % 60)).slice(-2); }
    function videoSheet(file, onFirst) {
      return new Promise(function (ok, no) {
        var url = URL.createObjectURL(file);
        var v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
        var done = false;
        var timer = setTimeout(function () { finish(new Error("That video took too long to open.")); }, 30000);
        function finish(err, blob) {
          if (done) return; done = true; clearTimeout(timer); URL.revokeObjectURL(url);
          if (err) no(err); else ok(blob);
        }
        v.onerror = function () { finish(new Error("This browser can't open that video. Try an MP4.")); };
        v.onloadedmetadata = function () {
          // Some files (screen recordings, browser-made clips) don't say how
          // long they are until you seek past the end once.
          if (!isFinite(v.duration) || !v.duration) {
            v.onseeked = function () { v.onseeked = null; v.currentTime = 0; setTimeout(build, 60); };
            v.currentTime = 1e7;
          } else build();
        };
        function build() {
          var dur = isFinite(v.duration) ? v.duration : 0;
          var cols = 2, n = 4;
          var w = 640, h = Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16));
          var head = 44;
          var c = document.createElement("canvas");
          c.width = w * cols; c.height = head + h * (n / cols);
          var g = c.getContext("2d");
          g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height);
          g.fillStyle = "#fff"; g.font = "600 22px system-ui, sans-serif";
          g.fillText("Video: " + (file.name || "clip") + " (" + clock(dur) + ") \u2014 4 stills in order", 16, 29);
          // distinct times, so every seek really moves (a seek to where the
          // video already is never reports back)
          var times = [0.08, 0.36, 0.64, 0.92].map(function (f, k) { return Math.max(dur * f, 0.05 + k * 0.05); });
          var i = 0;
          function next() {
            if (i >= n) { toJpeg(c).then(function (b) { finish(null, b); }); return; }
            v.currentTime = times[i];
          }
          v.onseeked = function () {
            var x = (i % cols) * w, y = head + Math.floor(i / cols) * h;
            g.drawImage(v, x, y, w, h);
            g.fillStyle = "rgba(0,0,0,.65)"; g.fillRect(x + 10, y + 10, 74, 30);
            g.fillStyle = "#fff"; g.font = "600 18px system-ui, sans-serif";
            g.fillText(clock(times[i]), x + 20, y + 31);
            if (i === 0 && onFirst) {
              var t = document.createElement("canvas"); t.width = 160; t.height = Math.round(160 * h / w);
              t.getContext("2d").drawImage(v, 0, 0, t.width, t.height);
              onFirst(t.toDataURL("image/jpeg", 0.7));
            }
            i++; next();
          };
          next();
        }
      });
    }
    var readKey = 0;
    function takeFiles(list) {
      var files = Array.prototype.slice.call(list || []).filter(function (f) {
        return /^image\//.test(f.type) || /^video\//.test(f.type);
      });
      if (!files.length) { if (list && list.length && HL.toast) HL.toast("Drop a photo or a video.", true); return; }
      var room = 4 - attached.length - reading.length;   // the server caps at 4 per turn
      if (room <= 0) { if (HL.toast) HL.toast("Four a message is the limit.", true); return; }
      files.slice(0, room).forEach(function (f) {
        var isVid = /^video\//.test(f.type);
        var p = { key: ++readKey, video: isVid, preview: isVid ? null : URL.createObjectURL(f) };
        reading.push(p); paintStrip();
        var started = Date.now();
        var ready = isVid ? videoSheet(f, function (src) { p.preview = src; paintStrip(); }) : shrink(f);
        ready.then(function (blob) {
          return fetch("/api/uploads", {
            method: "POST",
            headers: { "Content-Type": blob.type || "application/octet-stream", "X-Filename": (f.name || "image").replace(/[^\w. -]/g, "") + (isVid ? " (stills).jpg" : "") },
            body: blob,
          });
        }).then(function (r) {
          return r.json().then(function (d) {
            if (!r.ok) throw new Error(d.error || "Couldn't attach that.");
            return d;
          });
        }).then(function (d) {
          // let the read animation finish one pass rather than flash
          var wait = Math.max(0, 900 - (Date.now() - started));
          setTimeout(function () {
            reading = reading.filter(function (x) { return x !== p; });
            d.fresh = true; d.video = isVid;
            attached.push(d);
            paintStrip();
          }, wait);
        }).catch(function (err) {
          reading = reading.filter(function (x) { return x !== p; });
          paintStrip();
          if (HL.toast) HL.toast(err.message || "Couldn't attach that.", true);
        }).then(function () {
          if (!isVid && p.preview) setTimeout(function () { URL.revokeObjectURL(p.preview); }, 2000);
        });
      });
    }

    /* Drag a photo or video anywhere onto the chat. The target is the whole
       chat panel when there is one (o.dropTarget), else the composer. */
    function dropZone(el) {
      if (!el || el._hlDrop) return;
      el._hlDrop = true;
      var depth = 0;
      function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0; }
      el.addEventListener("dragenter", function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault(); depth++; el.classList.add("pbar-dropping");
      });
      el.addEventListener("dragover", function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      });
      el.addEventListener("dragleave", function () {
        if (--depth <= 0) { depth = 0; el.classList.remove("pbar-dropping"); }
      });
      el.addEventListener("drop", function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault(); depth = 0; el.classList.remove("pbar-dropping");
        takeFiles(e.dataTransfer.files);
        input.focus();
      });
    }
    form._dropZone = dropZone;

    function pickFiles() {
      if (o.onAttach) { o.onAttach(); return; }
      if (fileInput) fileInput.click();
    }

    /* The "@" button is gone from the bar. Addressing a turn to one employee
       is still possible — typing @ in the field opens the same menu, which
       is where anyone who wants it will look — but as a permanent button it
       sat next to the paperclip and the mic meaning something completely
       different from both, and most messages are for the whole team anyway.
       The element stays so every reference to `plus` keeps working; it is
       simply never shown. */
    var plus = HL.el("button", "pbar-tool");
    plus.type = "button";
    plus.hidden = true;
    plus.setAttribute("aria-label", "Choose who answers");
    plus.innerHTML = ICONS.at;
    // No sources at all means this chat is already somebody's — an employee's
    // own workspace. A button that can only ever say "no matches" doesn't ship.
    // (An empty array that fills from the server later is still a list.)
    // (kept hidden above regardless; typing "@" still opens the menu)
    plus.addEventListener("mousedown", function (e) { e.preventDefault(); });
    plus.addEventListener("click", function () {
      if (openKind) { closeMenu(); return; }
      tokenStart = -1;
      openMenu("at", "", -1);
      plus.setAttribute("data-on", "");
      input.focus();
    });
    bar.appendChild(plus);

    /* the paperclip */
    if (canAttach()) {
      fileInput = HL.el("input");
      fileInput.type = "file";
      fileInput.accept = "image/png,image/jpeg,image/gif,image/webp,video/*";
      fileInput.multiple = true;
      fileInput.hidden = true;
      fileInput.addEventListener("change", function () { takeFiles(fileInput.files); fileInput.value = ""; });
      form.appendChild(fileInput);

      var clip = HL.el("button", "pbar-tool");
      clip.type = "button";
      clip.setAttribute("aria-label", "Attach an image");
      clip.innerHTML = ICONS.clip;
      clip.addEventListener("mousedown", function (e) { e.preventDefault(); });
      clip.addEventListener("click", pickFiles);
      bar.appendChild(clip);
      dropZone(form);
    }

    /* the microphone — only when the browser can actually transcribe.
       SpeechRecognition is Chrome and Safari; Firefox has no implementation,
       and a mic button that silently does nothing is worse than no mic. */
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null, dictating = false;
    if (o.onDictate || SR) {
      var mic = HL.el("button", "pbar-tool pbar-mic");
      mic.type = "button";
      mic.setAttribute("aria-label", "Dictate");
      mic.innerHTML = ICONS.mic;
      mic.addEventListener("mousedown", function (e) { e.preventDefault(); });
      mic.addEventListener("click", function () {
        if (o.onDictate) { o.onDictate(); return; }
        if (dictating) { try { rec.stop(); } catch (e) {} return; }
        if (!rec) {
          rec = new SR();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = navigator.language || "en-AU";
          // Everything final is appended; the interim tail is shown but not
          // committed, so a half-heard word never ends up in the draft.
          var committed = "";
          rec.addEventListener("start", function () {
            dictating = true; committed = input.value;
            mic.setAttribute("data-on", ""); form.setAttribute("data-dictating", "");
          });
          rec.addEventListener("result", function (ev) {
            var done = "", live = "";
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
              var t = ev.results[i][0].transcript;
              if (ev.results[i].isFinal) done += t; else live += t;
            }
            if (done) committed = (committed ? committed.replace(/\s*$/, "") + " " : "") + done.trim();
            input.value = (committed + (live ? " " + live.trim() : "")).trim();
            grow(); sync();
          });
          var stop = function () {
            dictating = false;
            mic.removeAttribute("data-on"); form.removeAttribute("data-dictating");
            input.focus();
          };
          rec.addEventListener("end", stop);
          rec.addEventListener("error", function (e) {
            stop();
            if (HL.toast && e.error !== "aborted" && e.error !== "no-speech") {
              HL.toast(e.error === "not-allowed"
                ? "Microphone access was blocked."
                : "Dictation stopped: " + e.error, true);
            }
          });
        }
        try { rec.start(); } catch (e) { /* already running */ }
      });
      bar.appendChild(mic);
    }

    // who the turn is addressed to, when it isn't the whole team
    var whoChip = HL.el("button", "pbar-pick");
    whoChip.type = "button";
    whoChip.hidden = true;
    whoChip.addEventListener("click", function () { setWho(null); input.focus(); });
    bar.appendChild(whoChip);

    // The model picker. Hidden unless the caller supplies a list, and hidden
    // in demo mode where no model runs at all.
    var modelBtn = HL.el("button", "pbar-pick pbar-model");
    modelBtn.type = "button";
    modelBtn.setAttribute("aria-label", "Choose the model");
    // The list arrives from the server after the bar is built, so the button
    // starts hidden and modelsReady() reveals it. Checking length only at
    // construction would hide it forever.
    modelBtn.hidden = true;
    modelBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
    modelBtn.addEventListener("click", function () {
      if (openKind === "model") { closeMenu(); return; }
      tokenStart = -1;
      openMenu("model", "", -1);
      input.focus();
    });
    bar.appendChild(modelBtn);

    /* ---- effort ----
       How hard the model works the turn. Hidden for a model that rejects
       output_config (Haiku 4.5), because there would be nothing to set. */
    var efforts = o.efforts || [];
    var effort = null;
    var effortBtn = HL.el("button", "pbar-pick pbar-effort");
    effortBtn.type = "button";
    effortBtn.setAttribute("aria-label", "How hard to work this one");
    effortBtn.hidden = true;
    effortBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
    effortBtn.addEventListener("click", function () {
      if (openKind === "effort") { closeMenu(); return; }
      openMenu("effort");
      input.focus();
    });
    bar.appendChild(effortBtn);

    bar.appendChild(HL.el("span", "pbar-spacer"));

    var send = HL.el("button", "pbar-send");
    send.type = "submit";
    send.setAttribute("aria-label", "Send");
    var glyphSvg = el("svg", "pbar-glyph");
    glyphSvg.setAttribute("viewBox", "0 0 24 24");
    glyphSvg.setAttribute("aria-hidden", "true");
    glyphSvg.setAttribute("fill", "currentColor");
    glyphSvg.setAttribute("stroke", "currentColor");
    glyphSvg.setAttribute("stroke-width", "2");
    glyphSvg.setAttribute("stroke-linejoin", "round");
    var glyphPath = el("path");
    glyphPath.setAttribute("d", pathAt(ARROW, SQUARE, 0));
    glyphSvg.appendChild(glyphPath);
    send.appendChild(glyphSvg);
    bar.appendChild(send);

    field.appendChild(bar);
    form.appendChild(field);

    /* ---- the arrow → square morph ----
       rAF rather than CSS: `d` isn't reliably interpolable, and the component
       also squashes and tilts the glyph through the middle of the morph. */
    var morphT = 0, morphRAF = 0, isBusy = false;
    var DUR = o.morphDuration || 240, SQUASH = o.squash == null ? 0.12 : o.squash, TILT = o.tilt == null ? 8 : o.tilt;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion:reduce)").matches;

    var morphTimer = 0;
    function morphTo(target) {
      cancelAnimationFrame(morphRAF);
      clearTimeout(morphTimer);
      var dir = target > morphT ? 1 : -1;
      if (reduce) { morphT = target; paintGlyph(dir); return; }
      var from = morphT, t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / DUR);
        morphT = from + (target - from) * EASE(k);
        paintGlyph(dir);
        if (k < 1) morphRAF = requestAnimationFrame(step);
      })(t0);
      // rAF is paused in a background tab, so the tween alone would leave the
      // tile showing an arrow for the whole turn and only catch up when the
      // tab is looked at. A timer still fires there, so it settles the end
      // state regardless of whether a single frame was ever painted.
      morphTimer = setTimeout(function () {
        if (morphT === target) return;
        cancelAnimationFrame(morphRAF);
        morphT = target;
        paintGlyph(dir);
      }, DUR + 60);
    }
    function paintGlyph(dir) {
      glyphPath.setAttribute("d", pathAt(ARROW, SQUARE, morphT));
      var goo = reduce ? 0 : Math.sin(morphT * Math.PI);
      var sx = 1 - SQUASH * goo;
      glyphSvg.style.transform = goo
        ? "rotate(" + (dir * TILT * goo) + "deg) scale(" + sx + "," + (1 / sx) + ")"
        : "";
    }

    /* ---- state ---- */
    /* The effort popover: a labelled slider, not a list. Built once and
       re-shown, because the thumb animates between positions. */
    var effortPane = null, effortTrack = null, effortFill = null, effortThumb = null, effortLevel = null;
    function buildEffortPane() {
      effortPane = HL.el("div", "pbar-eff");
      var head = HL.el("div", "pbar-eff-head");
      head.appendChild(HL.el("span", "pbar-eff-title", "Effort"));
      effortLevel = HL.el("b", "pbar-eff-level");
      head.appendChild(effortLevel);
      effortPane.appendChild(head);

      var blurb = HL.el("p", "pbar-eff-blurb");
      effortPane.appendChild(blurb);
      effortPane._blurb = blurb;

      var ends = HL.el("div", "pbar-eff-ends");
      ends.appendChild(HL.el("span", null, "Faster, cheaper"));
      ends.appendChild(HL.el("span", null, "Harder, dearer"));
      effortPane.appendChild(ends);

      effortTrack = HL.el("div", "pbar-eff-track");
      effortTrack.setAttribute("role", "slider");
      effortTrack.tabIndex = 0;
      effortTrack.setAttribute("aria-label", "Effort");
      effortFill = HL.el("span", "pbar-eff-fill");
      effortTrack.appendChild(effortFill);
      efforts.forEach(function (e, i) {
        var dot = HL.el("i", "pbar-eff-dot");
        dot.style.left = stepAt(i);
        effortTrack.appendChild(dot);
      });
      effortThumb = HL.el("span", "pbar-eff-thumb");
      effortTrack.appendChild(effortThumb);
      effortPane.appendChild(effortTrack);

      var ticks = HL.el("div", "pbar-eff-ticks");
      efforts.forEach(function (e) { ticks.appendChild(HL.el("span", null, e.name)); });
      effortPane.appendChild(ticks);

      function fromPointer(ev) {
        var r = effortTrack.getBoundingClientRect();
        var k = (ev.clientX - r.left - 11) / Math.max(1, r.width - 22);
        setEffort(efforts[Math.max(0, Math.min(efforts.length - 1, Math.round(k * (efforts.length - 1))))]);
      }
      effortTrack.addEventListener("pointerdown", function (ev) {
        if (ev.button) return;
        try { effortTrack.setPointerCapture(ev.pointerId); } catch (e) { /* older browser */ }
        effortTrack.focus({ preventScroll: true });
        fromPointer(ev);
      });
      effortTrack.addEventListener("pointermove", function (ev) { if (ev.buttons & 1) fromPointer(ev); });
      effortTrack.addEventListener("keydown", function (ev) {
        var i = efforts.indexOf(effort);
        var step = (ev.key === "ArrowRight" || ev.key === "ArrowUp") ? 1
          : (ev.key === "ArrowLeft" || ev.key === "ArrowDown") ? -1 : 0;
        if (step) { ev.preventDefault(); setEffort(efforts[Math.max(0, Math.min(efforts.length - 1, i + step))]); }
        else if (ev.key === "Home") { ev.preventDefault(); setEffort(efforts[0]); }
        else if (ev.key === "End") { ev.preventDefault(); setEffort(efforts[efforts.length - 1]); }
        else if (ev.key === "Escape") { closeMenu(); input.focus(); }
      });
      return effortPane;
    }
    function stepAt(i) {
      return "calc(11px + (100% - 22px) * " + (i / Math.max(1, efforts.length - 1)) + ")";
    }
    function openEffort() {
      openKind = "effort";
      Array.prototype.slice.call(menu.querySelectorAll(".pbar-row,.pbar-empty")).forEach(function (n) { n.remove(); });
      if (!effortPane) buildEffortPane();
      if (effortPane.parentNode !== menu) menu.appendChild(effortPane);
      glow.style.opacity = "0";
      menu.hidden = false;
      menu.dataset.kind = "effort";
      paintEffort();
    }
    function paintEffort() {
      if (!effort) return;
      var i = efforts.indexOf(effort);
      var top = i === efforts.length - 1;
      effortBtn.innerHTML = "";
      var ic = HL.el("span", "pbar-eff-ic");
      ic.innerHTML = ICONS.spark;
      effortBtn.appendChild(ic);
      effortBtn.appendChild(HL.el("span", null, effort.name));
      effortBtn.toggleAttribute("data-top", top);
      effortBtn.title = effort.blurb || "";
      form.toggleAttribute("data-top-effort", top);
      if (!effortPane) return;
      effortLevel.textContent = effort.name;
      effortPane._blurb.textContent = effort.blurb || "";
      /* scaleX, not width. Animating width here could be left stranded
         mid-transition — the pane is shown and hidden as the menu opens, and
         an interrupted width transition kept reporting the old value forever,
         so the bar stopped matching the thumb. A transform cannot get stuck
         that way, and it doesn't make the browser re-lay-out the track on
         every frame either. The fill is full width and scaled down. */
      var tw = effortTrack.clientWidth || 1;
      var want = 11 + (tw - 22) * (i / Math.max(1, efforts.length - 1)) + 7;
      effortFill.style.transform = "scaleX(" + Math.min(1, want / tw).toFixed(4) + ")";
      effortThumb.style.left = stepAt(i);
      effortPane.toggleAttribute("data-top", top);
      /* The level drives the look: the fill deepens step by step rather than
         being one blue at every setting, so "harder" is visible and not just
         a word under a thumb. */
      effortPane.dataset.level = String(i);
      effortTrack.setAttribute("aria-valuemin", "0");
      effortTrack.setAttribute("aria-valuemax", String(efforts.length - 1));
      effortTrack.setAttribute("aria-valuenow", String(i));
      effortTrack.setAttribute("aria-valuetext", effort.name);
    }
    /* The top two steps cost real money — Max is 1.8x a normal turn and
       Ultracode 3x. Stepping up INTO one should feel like it: the thumb
       pulses once and a sheen runs the length of the fill. Played by
       re-adding a class on the next frame so it replays every time rather
       than only the first, and skipped entirely when stepping back down —
       a reward for choosing the expensive thing, not a tax on leaving it. */
    var BOOST_FROM = 3;              // index of "Max"
    function setEffort(e) {
      if (!e || e === effort) return;
      var was = efforts.indexOf(effort);
      var now = efforts.indexOf(e);
      effort = e;
      paintEffort();
      if (effortPane && now >= BOOST_FROM && now > was) {
        effortPane.classList.remove("is-boost");
        void effortPane.offsetWidth;          // force the restart
        effortPane.classList.add("is-boost");
        // Cleared when it finishes so the sheen element stops existing
        // between plays, rather than sitting parked off the end of the fill.
        clearTimeout(effortPane._boostT);
        effortPane._boostT = setTimeout(function () {
          effortPane.classList.remove("is-boost");
        }, 700);
      }
    }

    var model = null;
    function setModel(m) {
      model = m;
      if (!m) return;
      modelBtn.innerHTML = "";
      modelBtn.appendChild(HL.el("span", null, m.name));
      var chev = HL.el("span", "pbar-chev");
      chev.innerHTML = ICONS.chev;
      modelBtn.appendChild(chev);
      modelBtn.title = m.blurb || "";
      // A model that rejects output_config has no effort to offer. Hiding the
      // control is the honest move — leaving it there would be a slider that
      // silently does nothing, or worse, a 400.
      effortBtn.hidden = !(m.effort && efforts.length);
      if (effortBtn.hidden && openKind === "effort") closeMenu();
    }
    // Called once the model list has actually loaded (and never, in demo mode,
    // where no model runs and the button stays hidden).
    function modelsReady() {
      var list = o.models || [];
      if (!list.length) return;
      modelBtn.hidden = false;
      if (!model) setModel(list.filter(function (m) { return m.default; })[0] || list[0]);
      if (!effort && efforts.length) {
        effort = efforts.filter(function (e) { return e.default; })[0] || efforts[2] || efforts[0];
        paintEffort();
      }
    }
    modelsReady();

    var who = null;
    function setWho(emp) {
      who = emp;
      whoChip.hidden = !emp;
      if (emp) whoChip.textContent = emp.name + " ×";
      form.dataset.who = emp ? emp.key : "";
    }
    function sync() {
      // an attached image is a message on its own
      var armed = input.value.trim().length > 0 || attached.length > 0 || isBusy;
      send.toggleAttribute("data-armed", armed);
      send.disabled = !armed;
    }

    form.busy = function (on) {
      if (on === isBusy) return;
      isBusy = on;
      form.toggleAttribute("data-busy", on);
      send.setAttribute("aria-label", on ? "Stop" : "Send");
      morphTo(on ? 1 : 0);
      sync();
    };
    form.setWho = setWho;
    form.setModel = setModel;
    form.setEffort = setEffort;
    form.modelsReady = modelsReady;
    form.input = input;
    form.clear = function () {
      input.value = "";
      // the ids have gone with the message; the files stay on the server
      attached = []; paintStrip();
      grow(); sync(); closeMenu();
    };

    /* ---- events ---- */
    input.addEventListener("input", function () { grow(); sync(); scanToken(); });
    input.addEventListener("keydown", function (e) {
      if (openKind && rows.length) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          cursor = (cursor + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length;
          paintCursor();
          return;
        }
        if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
          e.preventDefault(); pick(rows[cursor].item); return;
        }
      }
      if (e.key === "Escape") { if (openKind) { e.preventDefault(); closeMenu(); } return; }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
    field.addEventListener("click", function (e) { if (e.target === field) input.focus(); });
    document.addEventListener("pointerdown", function (e) {
      if (!form.contains(e.target)) closeMenu();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (isBusy) { if (o.onStop) o.onStop(); return; }
      var text = input.value.trim();
      // An image on its own is a real message — "what's wrong with this?"
      // is most of why people attach a photo — so the send is armed by
      // either. The server still needs words, so a bare image carries a
      // plain default rather than an empty string.
      if (reading.length) { if (HL.toast) HL.toast("One sec, still reading your file.", true); return; }
      if (!text && !attached.length) return;
      var send = text || "Have a look at this.";
      var files = attached.map(function (a) { return a.id; });
      form.clear();
      if (o.onSend) o.onSend(send, {
        employee: who ? who.key : null,
        model: model ? model.id : null,
        effort: effort && model && model.effort ? effort.id : null,
        attachments: files,
      });
    });

    sync();
    return form;
  };
})();
