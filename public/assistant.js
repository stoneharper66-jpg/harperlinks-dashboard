/* Ask HarperLinks — the floating assistant.
   Lives on every page, remembers where you drag it, and opens a small chat
   that streams its real thinking (same /api/chat/stream the Command Centre
   uses, so it can genuinely do work, not just answer questions). */
(function () {
  "use strict";
  var HL = window.HL;
  var POS_KEY = "hl-fab-pos";

  var SKIN = "#1A1A1A";

  /* The house robot. Was electric violet with a cyan screen and a pink
     aerial — a 2010s gradient palette that stopped belonging the moment the
     app became paper and ink. It is a warm graphite now with a pale screen,
     so it reads as a machine sitting on a desk rather than a logo.
     8.11:1 on the cream page. */
  var INK = { B: "#5B4BE8", L: "#9A90F5", D: "#3E2FC7", S: "#0E1430", C: "#5FE9F7", U: "#5FE9F7", P: "#E84393" };

  /* One pixel body, many coats of paint — the AI Employees page uses this
     to give every employee their own face in their own colour.

     These are the ORIGINALS, restored byte-for-byte from b11ed20. I muted
     them, then "harmonised" them, and Stone's verdict on both was the same:
     dead. He is right and the lesson is worth writing down — the cast is not
     the brand. Six characters are supposed to be six people, and sanding
     them to one register to match a page turns a cast into a uniform. The
     page can be quiet while the people on it are not. */
  var TEAM_PAL = {
    social:      { B: "#22C55E", L: "#7DE6A8", D: "#168945", P: "#3E7BEA" }, // Sage — green
    sales:       { B: "#F59E0B", L: "#FBC55A", D: "#C57F07", P: "#E84393" }, // Flynn
    receptionist:{ B: "#3E7BEA", L: "#82ACF6", D: "#2E5BC2", P: "#2E5BC2" }, // Harper — blue
    manager:     { B: "#8B5CF6", L: "#B39BF8", D: "#6A3ED2", P: "#E84393" }, // Darcy
    support:     { B: "#EF4444", L: "#F79090", D: "#BE2626", P: "#3E7BEA" }, // Riley — red
    web:         { B: "#E84393", L: "#F27DB8", D: "#BE2A72", P: "#3E7BEA" }, // Indi — pink
  };

  /* Everyone is crowned now, each in their own colour, so the crown says who
     you are talking to rather than who outranks who — same rule as the site.
     Gold is left for the house robot: no id, no team colour, so it falls
     through to this and the unowned FAB stays the one in charge. */
  var GOLD = "#F6C445";   /* antique, not neon */

  /* The robot, drawn smooth. One head (graphite shell, white face, black
     visor, two eyes) and a status light across the forehead in the
     teammate's colour. Replaced the pixel art + crown, which read as a
     kids' game. Same 49x50 box and the same part names the animations
     hook into: px-u/px-c eyes blink, face-hurt is the ouch face, px-arm is
     the light (it used to be the crown) and px-crown is what gets recoloured. */
  /* Each teammate is their own flat character now (see characters.js):
     one bold colour, two eyes, a shape that is theirs. The house robot is
     the charcoal one. Same class hooks the animations use — px-c eyes,
     face-hurt the ouch face. */
  var TEAM_SHAPE = { receptionist: "bean", social: "sprout", sales: "flame", manager: "gem", support: "bubble", web: "star" };
  var HOUSE = "#B9BEC9";  /* silver: stands out on the dark page (was #8C8C96, too dim) */
  function smoothBot(colour, cls, id) {
    var shape = TEAM_SHAPE[id] || "robot";
    var c = TEAM_SHAPE[id] ? colour : HOUSE;
    if (window.HLChars) return HLChars.svg(shape, c, cls || "px-face");
    return "";
  }
  HL.teamShape = function (id) { return TEAM_SHAPE[id] || "robot"; };

  HL.botFace = function (id) {
    return smoothBot((TEAM_PAL[id] && TEAM_PAL[id].B) || GOLD, "px-face", id);
  };


  HL.mountAssistant = function () {
    if (document.getElementById("hlFab")) return;

    /* ---------- the bubble ---------- */
    var fab = HL.el("button", "hl-fab");
    fab.id = "hlFab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Ask HarperLinks");

    /* The mascot: a pixel robot drawn cell-by-cell from this map, so it stays
       crisp at any size and we can animate parts (arm wave, cursor blink).
       B blue · L highlight · D shade · S screen · C cyan · U blinking cursor */

    function botSVG() { return smoothBot(GOLD, "px-bot"); }
    fab.innerHTML = '<span class="px-wrap"><span class="fab-spark s1"></span><span class="fab-spark s2"></span><span class="fab-spark s3"></span>' + botSVG() + "</span>" + '<span class="fab-tip">Ask HarperLinks</span>';
    document.body.appendChild(fab);

    /* ---------- the panel ---------- */
    // A tiny version of whoever is currently on duty, for the header and
    // beside their messages. botFace() rather than botSVG() because botSVG
    // is hard-coded to the house INK — using it here put the purple house
    // robot next to a reply that Sage's green header said was Sage's.
    // ownerNow is var-hoisted and only read at call time.
    function miniBot(px) {
      return '<span class="ap-av" style="width:' + px + 'px;height:' + (px * 30 / 28).toFixed(0) + 'px">' +
        HL.botFace(ownerNow || undefined) + "</span>";
    }
    var panel = HL.el("div", "hl-apanel");
    panel.id = "hlAPanel";
    panel.innerHTML =
      '<div class="ap-head">' +
        miniBot(26) +
        '<span class="ap-who"><span class="ap-title">HarperLinks Assistant</span>' +
        '<span class="ap-sub"><i class="ap-on"></i>online · does real work</span></span>' +
        '<button class="ap-hist" type="button" aria-label="Your chats" title="Your chats">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg></button>' +
        '<button class="ap-x" type="button" aria-label="Close">×</button>' +
      "</div>" +
      '<div class="ap-hlist" hidden></div>' +
      '<div class="ap-msgs" id="apMsgs"></div>' +
      '<div class="ap-chips">' +
        '<button type="button">Write 3 posts for this week</button>' +
        '<button type="button">What\'s my day look like?</button>' +
        '<button type="button">Build me an automation</button>' +
      "</div>" +
      // one rounded box: what you've dropped in sits above the words
      '<form class="ap-form"><div class="ap-box"><div class="pbar-strip ap-strip" hidden></div><div class="ap-line">' +
      '<input type="text" placeholder="Ask, or drop something in…" maxlength="2000" autocomplete="off" />' +
      '<button type="submit" aria-label="Send">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>' +
      "</button></div></div>" +
      "</form>";
    document.body.appendChild(panel);

    var msgs = panel.querySelector(".ap-msgs");
    var form = panel.querySelector(".ap-form");
    var input = panel.querySelector(".ap-form input");

    /* Drag anything in — onto the open panel, or straight onto the
       character, which opens the panel to take it. */
    var kit = HL.attachKit({
      strip: panel.querySelector(".ap-strip"),
      focus: function () { input.focus(); },
      onText: function (t) { input.value = (input.value ? input.value + " " : "") + t; },
      onChange: function () { form.classList.toggle("has-att", kit.count() > 0); replace_(); },
    });
    var line = panel.querySelector(".ap-line");
    line.insertBefore(HL.attachButton(kit, "ai-clip ap-clip"), line.firstChild);
    kit.drop(panel);
    kit.drop(fab, { hint: false });
    fab.addEventListener("drop", function () {
      if (!panel.classList.contains("open")) toggle();
    });
    var chips = panel.querySelector(".ap-chips");
    chips.querySelectorAll("button").forEach(function (c) {
      c.addEventListener("click", function () {
        input.value = c.textContent;
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
    });

    /* ---------- position: restore, drag, remember ---------- */
    function clamp(x, y) {
      var w = fab.offsetWidth || 58, h = fab.offsetHeight || 58;
      return {
        x: Math.min(Math.max(minX(), x), Math.max(minX(), window.innerWidth - w - 8)),
        y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - h - 8)),
      };
    }
    // The sidebar is a no-park zone. He wanders and remembers where he
    // stood, and a robot standing on the nav is a robot blocking the nav —
    // Clients and Bookings were unclickable underneath him. He can cross it
    // mid-flight; he just can't SETTLE there.
    function minX() {
      var side = document.querySelector(".sidebar");
      if (!side) return 8;
      var sr = side.getBoundingClientRect();
      return sr.width > 0 && sr.left <= 0 ? Math.max(8, sr.right + 4) : 8;
    }
    // Put the panel beside him, always fully on screen: it takes whichever
    // side has more room and is told how tall it may be, so it can never be
    // cut off at the top or bottom of the window.
    function placePanel(p) {
      lastPoint = p;
      var fw = fab.offsetWidth || 58, fh = fab.offsetHeight || 68, GAP = 12, EDGE = 8;
      var leftHalf = p.x < window.innerWidth / 2;
      panel.classList.toggle("flip", leftHalf);
      var pw = panel.offsetWidth || 370;
      var px = leftHalf ? p.x : (p.x + fw - pw);
      panel.style.left = Math.min(Math.max(EDGE, px), Math.max(EDGE, window.innerWidth - pw - EDGE)) + "px";

      var roomBelow = window.innerHeight - (p.y + fh) - GAP - EDGE;
      var roomAbove = p.y - GAP - EDGE;
      var below = roomBelow >= roomAbove;

      /* Two bugs lived here, and together they are why the panel sometimes
         opened half off the bottom of the screen.

         Math.max(220, ...) forced a 220px minimum whether or not 220px
         existed. Park the robot near the bottom edge and the panel was told
         to be 220 tall in 90px of room, so it overflowed by definition.

         And offsetHeight was read on the very next line after maxHeight was
         set, before the browser had reflowed — so `ph` was the height of the
         PREVIOUS opening, and every clamp below it was arithmetic on a stale
         number. The first open after a long reply is the worst case, which
         is exactly when it was most noticeable.

         So: never ask for more room than the viewport has, then force a
         layout read before measuring, then clamp the bottom edge explicitly
         rather than trusting the top calculation to have got there. */
      var ceiling = window.innerHeight - EDGE * 2;
      var want = Math.min(500, Math.max(roomBelow, roomAbove));
      panel.style.maxHeight = Math.max(160, Math.min(want, ceiling)) + "px";

      void panel.offsetWidth;                      // flush layout before measuring
      var ph = Math.min(panel.offsetHeight || 320, ceiling);

      var top = below ? (p.y + fh + GAP) : (p.y - ph - GAP);
      top = Math.max(EDGE, Math.min(top, window.innerHeight - ph - EDGE));
      panel.style.top = top + "px";
    }
    /* placePanel runs when the panel opens, and only then — so anything that
       changed its height afterwards pushed it off the bottom of the screen:
       a reply arriving, the setup card rendering, the input growing to two
       lines. Watching the panel's own size and re-placing on every change
       is what makes "it always fits" true rather than true-at-the-moment-
       you-opened-it. The window listener covers the other half: resizing the
       browser, and a phone keyboard appearing. */
    var lastPoint = null;
    function replace_() { if (panel.classList.contains("open") && lastPoint) placePanel(lastPoint); }
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { replace_(); });
      ro.observe(panel);
    }
    window.addEventListener("resize", replace_);

    function place(x, y) {
      var p = clamp(x, y);
      fab.style.left = p.x + "px";
      fab.style.top = p.y + "px";
      fab.style.right = "auto";
      fab.style.bottom = "auto";
      // Measuring the panel forces a layout. Doing that on every pointer move
      // while he's being dragged is what made this feel sticky — so only do
      // it when the panel is actually open.
      if (panel.classList.contains("open")) placePanel(p);
      return p;
    }
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(POS_KEY) || "null"); } catch (e) { /* ignore */ }
    var start = saved || { x: window.innerWidth - 86, y: window.innerHeight - 96 };
    place(start.x, start.y);

    /* ---------- drag, and THROW ----------
       Release above the throw speed and he goes flying: gravity, wall
       bounces with a squash, spin from his horizontal speed, a dizzy
       wobble when he lands. Grab him mid-air to catch him. */
    var wrap = fab.querySelector(".px-wrap");
    var drag = null, flight = null;
    var calmMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* Once someone drags or throws him he is "moved": Home stops parking him
       above the ask box (home.css) and he stays exactly where he landed. */
    function markMoved() {
      fab.classList.add("moved");
      try { localStorage.setItem(POS_KEY + ".moved", "1"); } catch (e) { /* ignore */ }
    }
    try { if (localStorage.getItem(POS_KEY + ".moved")) fab.classList.add("moved"); } catch (e) { /* ignore */ }

    function savePos(isClick) {
      if (!isClick) markMoved();
      var p = clamp(fab.offsetLeft, fab.offsetTop);
      try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ }
    }
    function impact() {
      fab.classList.remove("impact");
      void fab.offsetWidth;
      fab.classList.add("impact");
      setTimeout(function () { fab.classList.remove("impact"); }, 200);
      hurtFace(450);
      say("hit");
    }
    // Commit wherever he is right now to real coordinates, then drop the
    // flight transform — one frame, no jump. Without this a mid-air catch
    // would teleport him back to where the throw began.
    // Commit a position and drop the flight transform in ONE visual frame.
    // The button has `transition: transform`, so clearing the transform
    // without suppressing it would GLIDE him back over 250ms — that was a
    // real bug: a mid-air catch sent him swooshing 100px+ from your hand.
    function commitAt(px, py) {
      fab.style.transition = "none";
      fab.style.left = px + "px";
      fab.style.top = py + "px";
      fab.style.transform = "";
      void fab.offsetWidth; // apply before the transition comes back
      fab.style.transition = "";
    }
    function stopFlight() {
      if (!flight) return;
      cancelAnimationFrame(flight.raf);
      commitAt(flight.px, flight.py);
      flight = null;
      fab.classList.remove("flying");
      wrap.classList.remove("easeback");
      wrap.style.transform = "";
    }
    function settleFlight() {
      var px = flight.px, py = flight.py;
      cancelAnimationFrame(flight.raf);
      flight = null;
      commitAt(px, py);
      fab.classList.remove("flying");
      // ease his tilt back upright, THEN the dizzy wobble — no snap
      wrap.classList.add("easeback");
      wrap.style.transform = "rotate(0deg)";
      setTimeout(function () {
        wrap.classList.remove("easeback");
        wrap.style.transform = "";
        fab.classList.add("dizzy");
        hurtFace(700);
        say("land", true);
        setTimeout(function () { fab.classList.remove("dizzy"); }, 650);
      }, 300);
      place(px, py);
      savePos();
    }

    /* ---- he has feelings ----
       Short speech bubbles that float up from wherever he is, and an ouch
       face that flashes on when he hits something. */
    var LINES = {
      throw_: ["WHEEE!", "aaaAAAH!", "not again!!", "I regret nothing!", "airborne!!"],
      hit: ["ow!", "oof!", "my pixels!!", "bonk", "ouch.", "that's a wall!"],
      land: ["...where am I?", "I'm fine. totally fine.", "rude.", "again! again!", "ow. just... ow."],
      pickup: ["hm?", "where we going?", "easy now…", "wait wait wait—"],
    };
    var lastSay = 0;
    function say(kind, force) {
      var now = Date.now();
      if (!force && now - lastSay < 600) return; // don't gabble
      lastSay = now;
      var pool = LINES[kind] || [];
      if (!pool.length) return;
      var b = document.createElement("div");
      b.className = "px-say";
      b.textContent = pool[(Math.random() * pool.length) | 0];
      document.body.appendChild(b);
      var r = fab.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top - 8;
      b.animate([
        { transform: "translate(-50%,0) translate(" + cx + "px," + cy + "px) scale(.6)", opacity: 0 },
        { transform: "translate(-50%,-12px) translate(" + cx + "px," + cy + "px) scale(1)", opacity: 1, offset: 0.18 },
        { transform: "translate(-50%,-30px) translate(" + cx + "px," + cy + "px) scale(1)", opacity: 1, offset: 0.75 },
        { transform: "translate(-50%,-46px) translate(" + cx + "px," + cy + "px) scale(.92)", opacity: 0 }
      ], { duration: 1150, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = function () { b.remove(); };
    }
    var botEl = null;
    function hurtFace(ms) {
      botEl = botEl || fab.querySelector(".px-bot");
      botEl.classList.add("hurt");
      clearTimeout(hurtFace._t);
      hurtFace._t = setTimeout(function () { botEl.classList.remove("hurt"); }, ms || 500);
    }

    /* ---- pixel dust ----
       Particles are driven by the Web Animations API, so the compositor
       animates them off the main thread — the trail costs the flight loop
       nothing. Little squares, to match the pixel art. */
    var dustLayer = null;
    var DUST_INKS = ["#4D7CF0", "#8FB2F8", "#5FE9F7", "#D81B72"];
    function dust(cx, cy, dvx, dvy, n, spread) {
      if (!dustLayer) {
        dustLayer = document.createElement("div");
        dustLayer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1198;overflow:hidden";
        document.body.appendChild(dustLayer);
      }
      if (dustLayer.childElementCount > 70) return; // cap, never jank
      for (var i = 0; i < n; i++) {
        var d = document.createElement("i");
        var size = 3 + Math.random() * 4;
        d.style.cssText = "position:absolute;left:0;top:0;width:" + size + "px;height:" + size +
          "px;background:" + DUST_INKS[(Math.random() * DUST_INKS.length) | 0] +
          ";border-radius:1px;will-change:transform,opacity";
        dustLayer.appendChild(d);
        var ang = Math.random() * 6.283, sp = spread * (0.3 + Math.random());
        var dx = -dvx * 0.06 + Math.cos(ang) * sp;
        var dy = -dvy * 0.06 + Math.sin(ang) * sp - 24 * Math.random();
        d.animate([
          { transform: "translate3d(" + cx + "px," + cy + "px,0) rotate(0deg) scale(1)", opacity: 0.95 },
          { transform: "translate3d(" + (cx + dx) + "px," + (cy + dy) + "px,0) rotate(" + ((Math.random() - 0.5) * 200) + "deg) scale(.35)", opacity: 0 }
        ], { duration: 380 + Math.random() * 260, easing: "cubic-bezier(.2,.7,.3,1)" })
          .onfinish = (function (el) { return function () { el.remove(); }; })(d);
      }
    }

    function startThrow(vx, vy) {
      if (panel.classList.contains("open")) {
        panel.classList.remove("open");
        fab.classList.remove("active");
      }
      fab.classList.add("flying");
      say("throw_", true);
      // freeze the origin; every frame moves a GPU transform, not layout
      var ox = fab.offsetLeft, oy = fab.offsetTop;
      var px = ox, py = oy, rot = 0;
      var G = 2600, BOUNCE = 0.55, DRAG = 0.1, started = performance.now(), last = started;
      var sp = Math.hypot(vx, vy), MAX = 3200;
      if (sp > MAX) { vx *= MAX / sp; vy *= MAX / sp; }

      function frame(now) {
        var dt = Math.min(0.03, (now - last) / 1000);
        last = now;
        var w = fab.offsetWidth, h = fab.offsetHeight;
        var minX = 8, maxX = window.innerWidth - w - 8;
        var minY = 8, floorY = window.innerHeight - h - 8;

        vy += G * dt;
        vx *= Math.max(0, 1 - DRAG * dt); // a touch of air drag
        px += vx * dt;
        py += vy * dt;

        if (px < minX) { px = minX; vx = -vx * BOUNCE; impact(); dust(px + w / 2, py + h / 2, vx, vy, 9, 80); }
        if (px > maxX) { px = maxX; vx = -vx * BOUNCE; impact(); dust(px + w / 2, py + h / 2, vx, vy, 9, 80); }
        if (py < minY) { py = minY; vy = -vy * BOUNCE; impact(); dust(px + w / 2, py + h / 2, vx, vy, 9, 80); }
        var onFloor = false;
        if (py >= floorY) {
          py = floorY;
          onFloor = true;
          if (vy > 180) { vy = -vy * BOUNCE; vx *= 0.85; impact(); dust(px + w / 2, py + h, vx, vy, 10, 90); }
          else { vy = 0; }
          vx *= Math.max(0, 1 - 5 * dt);
        }

        rot += vx * dt * 0.3;
        flight.px = px; flight.py = py;
        fab.style.transform = "translate3d(" + (px - ox) + "px," + (py - oy) + "px,0)";

        // squash-and-stretch ALONG the motion vector — rotate into the
        // velocity frame, stretch, rotate back out into his tumble
        var speed = Math.hypot(vx, vy);
        var st = Math.min(0.2, (speed / 3200) * 0.22);
        if (onFloor && vy === 0) st *= 0.3; // sliding, not flying
        var th = Math.atan2(vy, vx) * 57.2958;
        wrap.style.transform = "rotate(" + th.toFixed(1) + "deg) scale(" + (1 + st).toFixed(3) + "," + (1 - st).toFixed(3) + ") rotate(" + (rot - th).toFixed(1) + "deg)";

        // trail: emit by distance travelled, so it's continuous at any speed
        flight.trailAcc = (flight.trailAcc || 0) + speed * dt;
        while (flight.trailAcc > 13) {
          flight.trailAcc -= 13;
          dust(px + w / 2, py + h / 2, vx, vy, 1, 15);
        }

        var done = onFloor && vy === 0 && Math.abs(vx) < 24;
        if (done || now - started > 7000) { settleFlight(); return; }
        flight.raf = requestAnimationFrame(frame);
      }
      flight = { raf: requestAnimationFrame(frame), px: px, py: py };
    }

    fab.addEventListener("pointerdown", function (ev) {
      var caught = !!flight;
      stopFlight(); // catching him mid-air
      drag = {
        dx: ev.clientX - fab.offsetLeft,
        dy: ev.clientY - fab.offsetTop,
        moved: caught,       // a catch is a drag, never a click
        trail: [],
      };
      fab.setPointerCapture(ev.pointerId);
      fab.classList.add("dragging");
    });
    fab.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var nx = ev.clientX - drag.dx, ny = ev.clientY - drag.dy;
      if (Math.abs(nx - fab.offsetLeft) > 2 || Math.abs(ny - fab.offsetTop) > 2) {
        if (!drag.moved) say("pickup");
        drag.moved = true;
      }
      drag.trail.push({ x: nx, y: ny, t: performance.now() });
      if (drag.trail.length > 8) drag.trail.shift();
      place(nx, ny);
    });
    function endDrag(ev) {
      if (!drag) return;
      fab.classList.remove("dragging");
      try { fab.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }

      // velocity from the last ~100ms of movement
      var vx = 0, vy = 0;
      var trail = drag.trail, now = performance.now();
      var old = null;
      for (var i = 0; i < trail.length; i++) { if (now - trail[i].t <= 110) { old = trail[i]; break; } }
      var cur = trail[trail.length - 1];
      if (old && cur && cur.t > old.t) {
        vx = (cur.x - old.x) / (cur.t - old.t) * 1000;
        vy = (cur.y - old.y) / (cur.t - old.t) * 1000;
      }
      var wasDrag = drag.moved;
      drag = null;

      if (!wasDrag) { savePos(true); toggle(); return; }       // a click
      if (!calmMotion && Math.hypot(vx, vy) > 620) {        // a throw
        startThrow(vx, vy);
        return;
      }
      savePos();                                            // a gentle place
    }
    fab.addEventListener("pointerup", endDrag);
    fab.addEventListener("pointercancel", endDrag);

    /* idle quirks: every so often, when nobody's bothering him, he waves,
       hops, has a look around, or mutters a beep. Never while flying,
       being dragged, mid-chat, or in a hidden tab. */
    LINES.idle = ["beep.", "need anything?", "still here!", "all quiet. nice."];
    function quirk() {
      setTimeout(function () {
        if (!flight && !drag && !panel.classList.contains("open") && !document.hidden && !calmMotion) {
          var r = Math.random();
          var cls = r < 0.45 ? "idle-wave" : r < 0.75 ? "idle-hop" : r < 0.9 ? "idle-look" : null;
          if (cls) {
            fab.classList.add(cls);
            setTimeout(function () { fab.classList.remove(cls); }, 1000);
          } else {
            say("idle", true);
          }
        }
        quirk();
      }, 20000 + Math.random() * 18000);
    }
    quirk();

    // tab hidden mid-flight: rAF pauses, so land him now rather than resume
    // a stale trajectory whenever the tab comes back
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && flight) settleFlight();
    });
    window.addEventListener("resize", function () { if (!flight) place(fab.offsetLeft, fab.offsetTop); });

    /* ================= the working buddy =================
       Everything below is driven by REAL events. He only walks because a
       tool genuinely started; he only downs tools because the server said
       the step finished. There is no timer anywhere in here pretending to
       be work — if he's moving, something is actually happening. */

    // Which part of the app each tool belongs to. When a tool starts, he
    // walks to that part of the screen, so you can see where the work is
    // landing before the page even changes.
    var TOOL_HOME = {
      create_post: "social", schedule_post: "social", list_scheduled_posts: "social",
      update_post: "social", generate_image: "social", generate_photo: "social", generate_video: "social",
      get_insights: "analytics", research_competitor: "analytics",
      create_lead: "crm",
      book_appointment: "appointments",
      get_website: "website", build_website: "website", edit_website: "website",
      publish_website: "website", get_website_html: "website",
      ingest_website: "settings", get_knowledge: "settings",
      remember: "settings", recall: "settings", forget: "settings",
      add_task: "overview", list_tasks: "overview", complete_task: "overview",
      manage_employee: "employees", get_usage: "settings",
      list_automations: "automations", create_automation: "automations",
      test_automation: "automations", list_automation_options: "automations",
    };

    // Where on screen that part of the app lives right now. The sidebar link
    // is the honest answer — it's the thing you'd click to go there.
    function homeTarget(page) {
      var link = document.querySelector('#sideNav [data-page="' + page + '"]');
      if (!link) return null;
      // a row inside a folded section has no box — nothing to walk to
      var r = link.getBoundingClientRect();
      if (!r.width) return null;
      return { x: r.right + 14, y: r.top + r.height / 2 - fab.offsetHeight / 2 };
    }

    var walk = null;      // the in-progress walk, if any
    var restPos = null;   // where he was before he went to work

    function stopWalk() {
      if (!walk) return;
      cancelAnimationFrame(walk.raf);
      walk = null;
      fab.classList.remove("walking", "face-left");
    }

    /**
     * Walk him there. Not a teleport and not a CSS transition — a per-frame
     * step with a little bob, so it reads as "he went over to do the job".
     * A drag or a throw cancels it; the human always wins.
     */
    function walkTo(target, done) {
      if (!target || calmMotion) { if (done) done(); return; }
      stopWalk();
      stopFlight();
      var from = clamp(fab.offsetLeft, fab.offsetTop);
      var to = clamp(target.x, target.y);
      var dx = to.x - from.x, dy = to.y - from.y;
      var dist = Math.hypot(dx, dy);
      if (dist < 24) { if (done) done(); return; }
      var dur = Math.min(900, Math.max(260, dist * 1.15));
      var t0 = performance.now();
      fab.classList.add("walking");
      fab.classList.toggle("face-left", dx < 0);

      function frame(now) {
        if (drag || flight) { stopWalk(); return; }   // he's been grabbed
        var p = Math.min(1, (now - t0) / dur);
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; // easeInOutQuad
        var x = from.x + dx * e;
        var y = from.y + dy * e - Math.sin(p * Math.PI) * 18; // a little arc
        fab.style.left = x + "px";
        fab.style.top = y + "px";
        if (p < 1) { walk.raf = requestAnimationFrame(frame); return; }
        stopWalk();
        if (done) done();
      }
      walk = { raf: requestAnimationFrame(frame) };
    }

    // A small word balloon that says what he's actually doing right now.
    var statusBubble = null, statusHide = null;
    function status(text) {
      if (!text) {
        if (statusBubble) { statusBubble.classList.remove("on"); }
        return;
      }
      if (!statusBubble) {
        statusBubble = HL.el("div", "px-status");
        document.body.appendChild(statusBubble);
      }
      statusBubble.textContent = text;
      var r = fab.getBoundingClientRect();
      // flip to whichever side has room, so it never runs off screen
      var left = r.left + r.width / 2;
      statusBubble.classList.toggle("flip", left > window.innerWidth - 190);
      statusBubble.style.left = left + "px";
      statusBubble.style.top = (r.top - 10) + "px";
      statusBubble.classList.add("on");
      startFollow();
      clearTimeout(statusHide);
      statusHide = setTimeout(function () { statusBubble.classList.remove("on"); }, 4200);
    }
    // keep the balloon stuck to him while he walks
    function followStatus() {
      if (!statusBubble || !statusBubble.classList.contains("on")) return;
      var r = fab.getBoundingClientRect();
      statusBubble.style.left = (r.left + r.width / 2) + "px";
      statusBubble.style.top = (r.top - 10) + "px";
      statusBubble.classList.toggle("flip", r.left + r.width / 2 > window.innerWidth - 190);
    }
    /* Was setInterval(followStatus, 120) — eight wake-ups a second for the
       life of the page, each one calling getBoundingClientRect() and then
       writing styles, which is a forced synchronous layout. It early-returns
       when the balloon is hidden, so it was cheap, but "cheap" times forever
       is still the main thread never getting a clean frame.

       A rAF loop that only runs while the balloon is actually up: it costs
       nothing at all when it isn't, and it is smoother when it is, because
       it lands on the frame instead of 120ms away from it. */
    var followRaf = 0;
    function followLoop() {
      if (!statusBubble || !statusBubble.classList.contains("on")) { followRaf = 0; return; }
      followStatus();
      followRaf = requestAnimationFrame(followLoop);
    }
    function startFollow() { if (!followRaf) followRaf = requestAnimationFrame(followLoop); }

    /* ---- the public control surface ----
       social.js (every chat panel) and this file both drive him through
       this, so wherever the work is started from, he reacts the same. */
    var busyDepth = 0;
    var navPending = false;   // a page-open is mid-walk; don't interrupt it
    HL.buddy = {
      // "He's thinking" — the gap before a tool call, which is most of the wait.
      think: function (label) {
        busyDepth++;
        fab.classList.remove("idle-wave", "idle-hop", "idle-look");
        fab.classList.add("busy", "thinking");
        status(label || "Thinking…");
      },
      // A real tool started. Walk to where that work lives and roll sleeves up.
      tool: function (toolName, label) {
        fab.classList.remove("thinking");
        fab.classList.add("busy", "working");
        status(label || "Working…");
        var page = TOOL_HOME[toolName];
        if (!page) return;
        var t = homeTarget(page);
        if (!t) return;
        if (!restPos) restPos = clamp(fab.offsetLeft, fab.offsetTop);
        walkTo(t);
      },
      // A step finished — a quick nod, nothing more.
      step: function (ok) {
        fab.classList.remove("nod", "oops");
        void fab.offsetWidth;
        fab.classList.add(ok ? "nod" : "oops");
        setTimeout(function () { fab.classList.remove("nod", "oops"); }, 520);
      },
      // The turn is over. Down tools, walk home, and stay out of the way.
      done: function (msg) {
        busyDepth = Math.max(0, busyDepth - 1);
        if (busyDepth) return;                       // another job still running
        fab.classList.remove("thinking", "working");
        // If he's on his way to open a page, leave him to it. This used to
        // cut the walk short, which killed the callback that did the actual
        // navigating — the AI said it opened a page and nothing happened.
        if (navPending) return;
        status(msg || null);
        var home = restPos;
        restPos = null;
        if (home) {
          walkTo(home, function () { fab.classList.remove("busy"); savePos(); });
        } else {
          fab.classList.remove("busy");
        }
      },
      // Open a page — this is how the AI genuinely drives the app.
      goToPage: function (page, why) {
        var t = homeTarget(page);
        var home = restPos || clamp(fab.offsetLeft, fab.offsetTop);
        restPos = null;
        status(why || "Opening " + page + "…");

        navPending = true;
        function go() {
          if (!navPending) return;        // already handled
          navPending = false;
          location.hash = "#/" + page;
          walkTo(home, function () { fab.classList.remove("busy"); savePos(); });
        }
        if (t) walkTo(t, go); else go();
        // The walk can be cancelled — a drag, a resize, another turn starting.
        // The page still has to open, because the owner asked for it.
        setTimeout(go, 1400);
      },
      say: function (text) { status(text); },
    };

    /* ---------- the setup checklist, carried by the robot ----------
       It used to float in its own box in the corner. Stone wanted it to
       come from the robot, so now the robot wears a badge with how many
       steps are left, and tapping that badge opens the list beside him —
       wherever he happens to be standing. Every tick still comes from real
       account state on the server. */
    var setupPanel = null, setupData = null;

    var badge = HL.el("span", "fab-todo");
    badge.hidden = true;
    badge.title = "Finish setting up";
    fab.appendChild(badge);

    function placeSetup() {
      if (!setupPanel || setupPanel.hidden) return;
      var f = fab.getBoundingClientRect();
      var w = setupPanel.offsetWidth || 320, h = setupPanel.offsetHeight || 300, GAP = 12, EDGE = 10;
      var left = f.left + f.width / 2 - w / 2;
      setupPanel.style.left = Math.min(Math.max(EDGE, left), window.innerWidth - w - EDGE) + "px";
      var above = f.top - GAP - h;
      setupPanel.style.top = (above > EDGE ? above : Math.min(f.bottom + GAP, window.innerHeight - h - EDGE)) + "px";
    }

    function drawSetup() {
      if (!setupPanel || !setupData) return;
      var d = setupData;
      setupPanel.innerHTML = "";
      var head = HL.el("div", "fts-head");
      head.innerHTML = '<b>Finish setting up</b><span>' + d.done + ' of ' + d.total + ' done</span>';
      var x = HL.el("button", "fts-x", "×");
      x.addEventListener("click", function () { setupPanel.hidden = true; });
      head.appendChild(x);
      setupPanel.appendChild(head);

      d.steps.forEach(function (st) {
        var row = HL.el("div", "fts-step" + (st.done ? " done" : ""));
        row.innerHTML = '<span class="fts-tick">' + (st.done ? "✓" : "") + "</span>";
        var mid = HL.el("div");
        mid.appendChild(HL.el("div", "fts-t", st.title));
        mid.appendChild(HL.el("div", "fts-b", st.detail || st.body));
        if (!st.done) {
          var go = HL.el("button", "btn sm", st.cta);
          go.addEventListener("click", function () {
            setupPanel.hidden = true;
            HL.buddy.goToPage(st.page, st.cta);
          });
          mid.appendChild(go);
          if (st.id === "website" && !d.noWebsite) {
            var no = HL.el("button", "fts-alt", "I haven't got a website");
            no.addEventListener("click", function () {
              HL.post("/api/setup", { noWebsite: true }).then(loadSetup);
            });
            mid.appendChild(no);
          }
        }
        row.appendChild(mid);
        setupPanel.appendChild(row);
      });

      var hide = HL.el("button", "fts-alt", "Don't show this again");
      hide.addEventListener("click", function () {
        HL.post("/api/setup", { dismissed: true }).then(function () {
          setupPanel.hidden = true; badge.hidden = true;
        });
      });
      setupPanel.appendChild(hide);
      placeSetup();
    }

    function loadSetup() {
      return HL.api("/api/setup").then(function (d) {
        setupData = d;
        var left = d && d.ok ? d.total - d.done : 0;
        if (!d || !d.ok || !d.applies || d.dismissed || d.complete || !left) {
          badge.hidden = true;
          if (setupPanel) setupPanel.hidden = true;
          return;
        }
        badge.hidden = false;
        badge.textContent = left;
        if (setupPanel && !setupPanel.hidden) drawSetup();
      }).catch(function () { badge.hidden = true; });
    }

    badge.addEventListener("click", function (e) {
      e.stopPropagation();          // don't also open the chat
      if (!setupPanel) {
        setupPanel = HL.el("div", "fab-todo-panel");
        // start hidden, or the toggle below closes it the moment it's made
        setupPanel.hidden = true;
        document.body.appendChild(setupPanel);
      }
      setupPanel.hidden = !setupPanel.hidden;
      if (!setupPanel.hidden) { drawSetup(); startSetupFollow(); }
    });

    HL.refreshSetup = loadSetup;
    loadSetup();
    window.addEventListener("hashchange", function () { setTimeout(loadSetup, 900); });
    // the panel follows him around
    /* Same again: this ran every 150ms whether or not the setup card was on
       screen, and the card is hidden for all but a few seconds of a session. */
    var setupRaf = 0;
    function setupLoop() {
      if (!setupPanel || setupPanel.hidden) { setupRaf = 0; return; }
      placeSetup();
      setupRaf = requestAnimationFrame(setupLoop);
    }
    function startSetupFollow() { if (!setupRaf) setupRaf = requestAnimationFrame(setupLoop); }

    /* ---------- whose page is this? ----------
       The fab was always the generic HarperLinks robot, on every page. But
       each page belongs to someone — Social is Sage's, Customers is Flynn's
       — and the team already have faces. Standing on a page now shows you
       the specialist whose work it is, which is a free, honest reminder of
       who does what.

       Pages nobody owns (Billing, Account, HQ) keep the house robot rather
       than being assigned an employee who has nothing to do with them. */
    var PAGE_OWNER = {
      social: "social",            // Sage
      crm: "sales",                // Flynn
      customers: "sales",
      appointments: "receptionist",// Harper
      website: "web",              // Indi
      analytics: "manager",        // Darcy
      automations: "manager",
      health: "manager",
      // Home and AI Team are the whole team's pages, so the house
      // HarperLinks robot greets you there rather than one specialist.
      inbox: "support",            // Riley
      phone: "receptionist",
    };

    /* ---------- who's actually talking ----------
       The fab wore the specialist's face but the panel behind it still said
       "HarperLinks Assistant" in house blue and opened with the same
       sentence every time. So the face was the only thing that changed, and
       a face on its own is decoration. Each of them has a colour, a desk and
       a way of talking; opening them shows all three.

       The colour is TEAM_PAL's B — the same paint their pixels are drawn in,
       so the panel matches the robot that opened it rather than inventing a
       second palette. It is used for the header band, the ring around the
       avatar and the online dot, NOT for text or the send button: Flynn's
       amber and Riley's red are fine as identity and fail as either a
       readable label or an action colour. */
    var ROSTER = {
      social: { name: "Sage", sub: "Social · writes & schedules",
        hi: "Sage here — posts and planning are my desk. Tell me what you want going out this week.",
        chips: ["Write 3 posts for this week", "What should I post today?", "Plan out next month"] },
      sales: { name: "Flynn", sub: "Sales · leads & follow-ups",
        hi: "Flynn here. Leads, follow-ups and whoever's gone quiet — that's mine. Who do you want chased?",
        chips: ["Who hasn't been followed up?", "Chase my quiet leads", "Add a new enquiry"] },
      receptionist: { name: "Harper", sub: "Front desk · calls & diary",
        hi: "Harper here. I take the calls and keep the diary straight. Want me to run through your day?",
        chips: ["What's my day look like?", "Book someone in", "Who's coming tomorrow?"] },
      manager: { name: "Darcy", sub: "Manager · numbers & automations",
        hi: "Darcy here. I watch the numbers and keep the others pointed the right way. Ask me what's working.",
        chips: ["What's working this month?", "Where am I losing money?", "Build me an automation"] },
      support: { name: "Riley", sub: "Support · answers the awkward ones",
        hi: "Riley here. I answer the messages you'd rather not. Want to see what's come in?",
        chips: ["What's come in?", "Draft a reply for me", "What are people asking?"] },
      web: { name: "Indi", sub: "Website · words & layout",
        hi: "Indi here. Your website is mine — words, layout, the lot. Tell me what to change.",
        chips: ["Change my homepage", "Add our opening hours", "Make it feel more premium"] },
    };
    var HOUSE = { name: "HarperLinks Assistant", sub: "online · does real work",
      hi: "I'm right here. Ask me anything, or tell me to do something — write posts, build an automation, change your website.",
      chips: ["Write 3 posts for this week", "What's my day look like?", "Build me an automation"] };

    function castOf(who) { return ROSTER[who] || HOUSE; }
    /* The fallback was INK.B — the old violet house robot. On the site the
       house wears gold, so the one you talk to most looked like a different
       character depending on which half of the product you were in. */
    function colourOf(who) { return (TEAM_PAL[who] && TEAM_PAL[who].B) || GOLD; }

    /* Whoever's face is on the fab is who greets you, in their colour, with
       their own suggestions. The message itself still goes to the router
       unnamed — naming an employee RESTRICTS the toolbox (see src/router.js),
       so pinning the panel to Flynn on the Customers page would quietly take
       away its ability to write a post. The face says whose area you're
       standing in; it doesn't narrow what you can ask for, and the subtitle
       says the desk rather than claiming they're the only one listening. */
    function dressPanel(who) {
      var c = castOf(who), col = colourOf(who);
      panel.style.setProperty("--bot", col);
      panel.setAttribute("data-shape", HL.teamShape(who));
      panel.querySelector(".ap-title").textContent = c.name;
      var sub = panel.querySelector(".ap-sub");
      sub.innerHTML = '<i class="ap-on"></i>';
      sub.appendChild(document.createTextNode(c.sub));

      var av = panel.querySelector(".ap-head .ap-av");
      if (av) av.innerHTML = HL.botFace(who || undefined);

      chips.innerHTML = "";
      c.chips.forEach(function (t) {
        var b = HL.el("button", null, t);
        b.type = "button";
        b.addEventListener("click", function () {
          input.value = t;
          form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        });
        chips.appendChild(b);
      });

      // If the only thing said so far is a hello, it should be THIS one's
      // hello — otherwise walking from Social to Customers leaves Sage's
      // line sitting under Flynn's face. The little avatar beside it has to
      // change with the words: add() paints it once, at the moment the row
      // is built, so swapping only the text left Sage's green robot
      // introducing itself as Flynn.
      if (greetEl && msgs.children.length === 1) {
        greetEl.textContent = c.hi;
        var gav = greetEl.parentNode && greetEl.parentNode.querySelector(".ap-av");
        if (gav) gav.innerHTML = HL.botFace(who || undefined);
      }
    }

    var ownerNow;            // undefined, not null: an unowned page IS null,
                             // and starting at null skipped the first dress
    var faceLater = false;
    function faceForPage() {
      /* Dec 12: whoever you are talking to stays put. Moving to another page
         used to swap them for that page's teammate mid-job, so the one you
         asked looked like they had vanished. Swap once the chat is closed. */
      if (busy || panel.classList.contains("open")) { faceLater = true; return; }
      faceLater = false;
      var page = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";
      var who = PAGE_OWNER[page] || null;
      if (who === ownerNow) return;
      ownerNow = who;
      dressPanel(who);
      var wrap = fab.querySelector(".px-wrap");
      if (!wrap) return;
      var old = wrap.querySelector("svg");
      // botFace() with no id falls through to INK alone, which IS the house
      // robot — so an unowned page gets it rather than keeping whoever was
      // on the last page, which is what happened when this returned early.
      var tmp = HL.el("span");
      tmp.innerHTML = HL.botFace(who || undefined);
      var next = tmp.firstChild;
      if (!next) return;
      next.setAttribute("class", "px-bot");
      if (old) wrap.replaceChild(next, old); else wrap.appendChild(next);
      var name = who ? castOf(who).name : null;
      var tip = fab.querySelector(".fab-tip");
      if (tip) tip.textContent = name ? "Ask " + name : "Ask HarperLinks";
      fab.setAttribute("aria-label", name ? "Ask " + name : "Ask HarperLinks");
    }
    faceForPage();
    window.addEventListener("hashchange", faceForPage);

    /* ---------- the setup checklist, on the assistant ----------
       It used to open Home's right rail. It belongs here: it is the only
       thing on Home that stops mattering after week one, and the robot is
       already what explains the product. A small count sits on the fab so
       you know there is something outstanding without opening anything,
       and the list itself is pinned above the conversation until it's done
       or dismissed — then the badge and the card both go for good. */
    var setupSlot = null, setupBadge = null;

    function paintSetup() {
      HL.api("/api/checklist").then(function (ck) {
        var outstanding = ck && !ck.dismissed && ck.done < ck.total;
        if (setupBadge) setupBadge.remove();
        setupBadge = null;
        if (setupSlot) { setupSlot.remove(); setupSlot = null; }
        if (!outstanding) return;

        setupBadge = HL.el("span", "fab-badge", ck.done + "/" + ck.total);
        setupBadge.title = (ck.total - ck.done) + " setup step"
          + (ck.total - ck.done > 1 ? "s" : "") + " left";
        fab.appendChild(setupBadge);

        setupSlot = HL.el("div", "ap-setup");
        if (HL.buildSetup) HL.buildSetup(setupSlot, ck);
        // folded inside the chat panel so it never pushes the conversation off screen
        var sc = setupSlot.querySelector(".setup"); if (sc) sc.classList.add("shut");
        msgs.parentNode.insertBefore(setupSlot, msgs);
      }).catch(function () { /* no checklist, no card */ });
    }
    paintSetup();
    // a completed step elsewhere should clear the badge without a reload
    window.addEventListener("hashchange", function () { setTimeout(paintSetup, 400); });

    /* ---------- open / close ----------
       Each time the owner opens the assistant after closing it, it starts a
       fresh conversation; the old one is saved and listed under "Your chats".
       Closing it for a walkthrough (the tour) is not the owner closing it, so
       the conversation carries on when they come back. */
    function newThread() { return "a-" + Date.now().toString(36); }
    var thread = newThread(), hasTurns = false, freshNext = false;
    var greeted = false, greetEl = null;
    function startFresh() {
      thread = newThread(); hasTurns = false;
      msgs.innerHTML = "";
      chips.classList.remove("off");
      greetEl = add("bot", castOf(ownerNow).hi);
    }
    function hidePanel() {
      panel.classList.remove("open");
      fab.classList.remove("active");
      hlist.hidden = true;
      if (faceLater) setTimeout(faceForPage, 0);
    }
    function toggle() {
      var opening = !panel.classList.contains("open");
      if (opening) {
        place(fab.offsetLeft, fab.offsetTop);
        placePanel(clamp(fab.offsetLeft, fab.offsetTop));
        panel.classList.add("open");
        fab.classList.add("active");
        if (HL.endTour) HL.endTour();
        if (!greeted) { greeted = true; startFresh(); }
        else if (freshNext && hasTurns) startFresh();
        freshNext = false;
        setTimeout(function () { input.focus(); }, 180);
      } else {
        hidePanel();
        freshNext = true;
      }
    }
    panel.querySelector(".ap-x").addEventListener("click", toggle);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("open")) toggle();
    });

    /* ---------- your chats ---------- */
    var hlist = panel.querySelector(".ap-hlist");
    function when(iso) {
      if (!iso) return "Earlier";
      var d = new Date(iso), now = new Date();
      if (d.toDateString() === now.toDateString())
        return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      return d.toLocaleDateString([], { day: "numeric", month: "short" });
    }
    function openThread(id) {
      hlist.hidden = true;
      HL.api("/api/chat/history?thread=" + encodeURIComponent(id)).then(function (out) {
        var t = (out && out.transcript) || [];
        thread = id; hasTurns = t.length > 0;
        msgs.innerHTML = "";
        if (!t.length) { greetEl = add("bot", castOf(ownerNow).hi); return; }
        t.slice(-40).forEach(function (m) { if (m.text) add(m.role === "user" ? "user" : "bot", m.text); });
        msgs.scrollTop = msgs.scrollHeight;
      });
    }
    panel.querySelector(".ap-hist").addEventListener("click", function () {
      if (!hlist.hidden) { hlist.hidden = true; return; }
      hlist.innerHTML = "";
      var fresh = HL.el("button", "ap-hnew", "+ New chat");
      fresh.type = "button";
      fresh.addEventListener("click", function () { hlist.hidden = true; startFresh(); input.focus(); });
      hlist.appendChild(fresh);
      var box = HL.el("div", "ap-hitems");
      box.appendChild(HL.el("p", "ap-hnote", "Loading your chats…"));
      hlist.appendChild(box);
      hlist.hidden = false;
      HL.api("/api/chat/threads").then(function (out) {
        var list = ((out && out.threads) || []).filter(function (t) { return t.thread !== thread || hasTurns; });
        box.innerHTML = "";
        if (!list.length) { box.appendChild(HL.el("p", "ap-hnote", "No saved chats yet. They'll show up here after you talk to me.")); return; }
        list.forEach(function (t) {
          var b = HL.el("button", "ap-hitem" + (t.thread === thread ? " on" : ""));
          b.type = "button";
          b.appendChild(HL.el("b", null, t.title || "Chat"));
          b.appendChild(HL.el("i", null, when(t.updatedAt)));
          b.addEventListener("click", function () { openThread(t.thread); });
          box.appendChild(b);
        });
      }).catch(function () { box.innerHTML = ""; box.appendChild(HL.el("p", "ap-hnote", "Couldn't load your chats.")); });
    });

    /* ---------- show me where ----------
       When the assistant takes the owner somewhere to do something, it gets
       out of the way: the chat closes and a ring + note points at each thing
       to click, one at a time. Points are found by their visible label. */
    var tour = null;
    function norm(t) { return String(t || "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function visible(el) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    }
    function mine(el) { return panel.contains(el) || fab.contains(el) || (tour && tour.tip.contains(el)); }
    function findTarget(label) {
      var want = norm(label);
      if (!want) return null;
      var best = null, score = 0;
      var cands = document.querySelectorAll("button,a,label,[role=tab],input,textarea,select,h1,h2,h3,h4,legend");
      for (var i = 0; i < cands.length; i++) {
        var el = cands[i];
        if (mine(el) || !visible(el)) continue;
        var t = norm(el.innerText || el.value || el.placeholder || el.getAttribute("aria-label"));
        if (!t) continue;
        var sc = t === want ? 4 : t.indexOf(want) === 0 && t.length < want.length + 25 ? 3
          : t.indexOf(want) > -1 && t.length < want.length * 2 + 10 ? 2 : 0;
        if (sc > score) { score = sc; best = el; }
      }
      if (!best) {
        // any element whose own text is exactly the label
        var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          var p = w.currentNode.parentElement;
          if (p && norm(w.currentNode.nodeValue) === want && !mine(p) && visible(p)) { best = p; break; }
        }
      }
      if (!best) return null;
      // a field label points at its field too
      var field = null;
      if (best.tagName === "LABEL") {
        field = (best.htmlFor && document.getElementById(best.htmlFor)) || best.querySelector("input,select,textarea");
        if (!field) {
          var n = best.nextElementSibling;
          while (n && !field) { field = /INPUT|SELECT|TEXTAREA/.test(n.tagName) ? n : n.querySelector && n.querySelector("input,select,textarea"); n = n.nextElementSibling; }
        }
        if (!field && best.parentElement) field = best.parentElement.querySelector("input,select,textarea");
      }
      return { el: best, field: field && visible(field) ? field : null };
    }
    function box(t) {
      var a = t.el.getBoundingClientRect();
      if (!t.field) return a;
      var b = t.field.getBoundingClientRect();
      var l = Math.min(a.left, b.left), tp = Math.min(a.top, b.top);
      return { left: l, top: tp, width: Math.max(a.right, b.right) - l, height: Math.max(a.bottom, b.bottom) - tp,
        right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
    }
    function placeTour() {
      if (!tour) return;
      var tip = tour.tip, ring = tour.ring;
      if (!tour.target) {
        ring.hidden = true;
        tip.style.left = Math.max(12, (window.innerWidth - tip.offsetWidth) / 2) + "px";
        tip.style.top = "90px";
        return;
      }
      var r = box(tour.target), P = 6;
      ring.hidden = false;
      ring.style.left = (r.left - P) + "px"; ring.style.top = (r.top - P) + "px";
      ring.style.width = (r.width + P * 2) + "px"; ring.style.height = (r.height + P * 2) + "px";
      var w = tip.offsetWidth, h = tip.offsetHeight, G = 14;
      var left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
      var top = r.bottom + G + h < window.innerHeight - 8 ? r.bottom + G : Math.max(8, r.top - G - h);
      tip.style.left = left + "px"; tip.style.top = top + "px";
      tip.classList.toggle("above", top < r.top);
    }
    function showStep() {
      var st = tour.steps[tour.i], tries = 0;
      var cnt = tour.count;
      tour.tip.querySelector(".tour-n").textContent = cnt ? "Step " + (cnt.at + tour.i) + " of " + cnt.of
        : tour.steps.length > 1 ? "Step " + (tour.i + 1) + " of " + tour.steps.length : "";
      var sayEl = tour.tip.querySelector(".tour-say");
      if (tour.typed && HL.typeInto) HL.typeInto(sayEl, st.say); else sayEl.textContent = st.say;
      tour.tip.querySelector(".tour-next").textContent = tour.i < tour.steps.length - 1 ? "Next" : (st.doneLabel || (tour.onDone ? "Next" : "Done"));
      tour.target = null;
      tour.ring.hidden = true;
      tour.tip.classList.add("wait");
      (function look() {
        if (!tour) return;
        var t = findTarget(st.label);
        if (!t && tries++ < 20) { setTimeout(look, 150); return; }   // page still drawing
        tour.target = t;
        tour.tip.classList.remove("wait");
        if (!t && !tour.typed) tour.tip.querySelector(".tour-say").textContent = st.say + " (Look for “" + st.label + "”.)";
        if (t) t.el.scrollIntoView({ block: "center", behavior: "smooth" });
        setTimeout(placeTour, t ? 380 : 0);
        placeTour();
      })();
    }
    HL.endTour = function (finished) {
      if (!tour) return;
      var after = finished === true ? tour.onDone : tour.onStop;
      tour.ring.remove(); tour.tip.remove();
      window.removeEventListener("scroll", placeTour, true);
      window.removeEventListener("resize", placeTour);
      document.removeEventListener("click", tour.onClick, true);
      document.body.classList.remove("hl-touring");
      tour = null;
      if (after) after();
    };
    /* opts (all optional): who — face markup + name, so a teammate is the
       one talking; onDone — after the last step's Done; onStop — after Stop;
       count — {at, of} to number steps across a longer tutorial. */
    HL.tour = function (steps, opts) {
      opts = opts || {};
      steps = (steps || []).filter(function (x) { return x && x.label; });
      HL.endTour();
      if (!steps.length) return;
      // Dec 12: the chat stays open beside the walkthrough (it used to vanish)
      var ring = HL.el("div", "hl-tour-ring");
      var tip = HL.el("div", "hl-tour-tip" + (opts.who ? " has-who" : ""));
      tip.innerHTML = (opts.who ? '<div class="tour-who">' + opts.who.face + "<b>" + HL.esc(opts.who.name) + "</b></div>" : "") +
        '<span class="tour-n"></span><p class="tour-say"></p>' +
        '<div class="tour-row"><button type="button" class="tour-x">Stop</button><button type="button" class="tour-next">Next</button></div>';
      document.body.appendChild(ring); document.body.appendChild(tip);
      document.body.classList.add("hl-touring");
      tour = { steps: steps, i: 0, ring: ring, tip: tip, target: null, onDone: opts.onDone, onStop: opts.onStop, count: opts.count, typed: !!opts.who };
      function next() {
        if (!tour) return;
        if (tour.i >= tour.steps.length - 1) { HL.endTour(true); return; }
        tour.i++; showStep();
      }
      tip.querySelector(".tour-next").addEventListener("click", next);
      tip.querySelector(".tour-x").addEventListener("click", function () { HL.endTour(); });
      // pressing the highlighted button counts as doing the step
      tour.onClick = function (e) {
        if (!tour || !tour.target || tip.contains(e.target)) return;
        var el = tour.target.el;
        if (/BUTTON|A/.test(el.tagName) && el.contains(e.target)) setTimeout(next, 250);
      };
      document.addEventListener("click", tour.onClick, true);
      window.addEventListener("scroll", placeTour, true);
      window.addEventListener("resize", placeTour);
      showStep();
    };

    /* ---------- messages ---------- */
    var typingNow = null;
    /* The teammate's mood drives their animation (apanel.css): "think" while
       the server works, "type" while the reply types in, nothing at rest. */
    function setMood(m) { if (m) panel.setAttribute("data-mood", m); else panel.removeAttribute("data-mood"); }
    function add(kind, text, typed) {
      var el;
      if (kind.indexOf("bot") === 0) {
        var row = HL.el("div", "ap-row");
        row.innerHTML = miniBot(20);
        el = HL.el("div", "ap-m " + kind);
        row.appendChild(el);
        msgs.appendChild(row);
        /* Replies type in word by word. A finished paragraph appearing all
           at once reads as a lookup; watching it arrive reads as someone
           answering. Only for live replies — restored history and the
           greeting are already-said things and land immediately. */
        // Type the plain words, then swap in the formatted version, so
        // **bold** and lists render instead of showing their stars.
        var plain = HL.mdPlain ? HL.mdPlain(text) : text;
        var rich = function () { if (HL.md) el.innerHTML = HL.md(text); };
        if (typed) {
          if (typingNow) typingNow.finish();
          setMood("type");
          typingNow = HL.typeInto(el, plain, function () {
            if (!el.classList.contains("typing") && el.textContent === plain) { rich(); setMood(""); }
            msgs.scrollTop = msgs.scrollHeight;
          });
        } else {
          el.textContent = plain; rich();
        }
      } else {
        el = HL.el("div", "ap-m " + kind);
        // a setup walkthrough carries the page guide for the AI — not for the bubble
        var said = String(text).replace(/\n\n\(I'm on that page now[\s\S]*\)$/, "");
        if (HL.fillSent) HL.fillSent(el, said); else el.textContent = said;
        msgs.appendChild(el);
      }
      if (msgs.children.length > 1) chips.classList.add("off");
      msgs.scrollTop = msgs.scrollHeight;
      return el;
    }

    // a live thinking block, same honesty rules as the main chat: a row only
    // appears because the server said that step really started
    function thinkBlock() {
      var box = HL.el("div", "ap-think");
      var head = HL.el("div", "ap-think-head");
      head.innerHTML = '<span class="ap-tface">' + HL.botFace(ownerNow || undefined) + '</span><span class="ap-dots"><i></i><i></i><i></i></span><span class="apt-label">Thinking…</span>';
      box.appendChild(head);
      var list = HL.el("div", "ap-think-list");
      box.appendChild(list);
      msgs.appendChild(box);
      msgs.scrollTop = msgs.scrollHeight;
      var waiting = {}, done = 0;
      function label(t) { return (HL.STEP_LABELS && HL.STEP_LABELS[t]) || t; }
      return {
        say: function (t) { head.querySelector(".apt-label").textContent = t; },
        start: function (tool) {
          var r = HL.el("div", "ap-step pending");
          r.innerHTML = '<span class="ap-spin"></span><span>' + HL.esc(label(tool)) + "</span>";
          list.appendChild(r);
          (waiting[tool] = waiting[tool] || []).push(r);
          msgs.scrollTop = msgs.scrollHeight;
        },
        finish: function (tool, ok) {
          var r = (waiting[tool] || []).shift();
          if (!r) { r = HL.el("div", "ap-step"); list.appendChild(r); }
          r.className = "ap-step";
          r.innerHTML = (ok ? '<span class="ap-ok">✓</span>' : '<span class="ap-bad">!</span>') +
            "<span>" + HL.esc(label(tool)) + "</span>";
          done++;
          msgs.scrollTop = msgs.scrollHeight;
        },
        done: function () {
          box.classList.add("settled");
          head.querySelector(".ap-dots").remove();
          var tf = head.querySelector(".ap-tface"); if (tf) tf.remove();
          head.querySelector(".apt-label").textContent = done ? "Did " + done + " step" + (done > 1 ? "s" : "") : "Thought it through";
        },
        drop: function () { box.remove(); },
      };
    }

    var busy = false;
    /* Other parts of the app (the setup checklist) hand the assistant a
       question as if the owner had typed it: open the panel, send it. */
    var askExtra = null;
    /* Talking to one bot from the Bot shop: every message goes to it until
       the owner clears the chip. */
    var talkTo = null, talkChip = null;
    function setTalkTo(bot) {
      talkTo = bot || null;
      if (talkChip) { talkChip.remove(); talkChip = null; }
      if (!talkTo) return;
      talkChip = HL.el("div", "ap-talkto");
      var face = HL.el("span", "ap-talkto-face");
      if (window.HLChars && bot.shape) face.innerHTML = HLChars.svg(bot.shape, bot.color);
      talkChip.appendChild(face);
      talkChip.appendChild(HL.el("span", null, "Talking to " + bot.name));
      var x = HL.el("button", "ap-talkto-x", "\u00d7");
      x.type = "button"; x.setAttribute("aria-label", "Stop talking to " + bot.name);
      x.addEventListener("click", function () { setTalkTo(null); input.focus(); });
      talkChip.appendChild(x);
      form.parentNode.insertBefore(talkChip, form);
    }
    HL.chatWithBot = function (bot, prefill) {
      if (!panel.classList.contains("open")) toggle();
      setTalkTo(bot);
      if (prefill != null) input.value = prefill;
      setTimeout(function () { input.focus(); }, 60);
    };
    // A teammate says something in the chat without being asked (the end of
    // the tutorial). Typed in like any live reply.
    HL.assistantSay = function (text) {
      if (!panel.classList.contains("open")) toggle();
      add("bot", text, true);
    };
    HL.openAssistant = function (prefill) {
      if (!panel.classList.contains("open")) toggle();
      if (prefill != null) input.value = prefill;
      setTimeout(function () { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} }, 60);
    };
    HL.askAssistant = function (text, extra) {
      if (!panel.classList.contains("open")) toggle();
      if (busy) return;
      askExtra = extra || null;
      input.value = text;
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { cancelable: true }));
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (busy) return;
      if (kit.busy()) { if (HL.toast) HL.toast("One sec, still reading your file.", true); return; }
      if (!text && !kit.count()) return;
      var shown = kit.snapshot();
      var files = kit.ids();
      var said = text || kit.fallback();
      text = kit.wrap(said);
      busy = true;
      form.classList.add("sending");
      if (typingNow) typingNow.finish();
      var ub = add("user", said);
      if (shown.length && ub) HL.attachPreview(ub, shown);
      input.value = "";
      kit.clear();
      setTimeout(function () { form.classList.remove("sending"); }, 400);

      var think = thinkBlock();
      setMood("think");
      var settled = false;
      hasTurns = true;
      var payload = { thread: thread, message: askExtra ? text + "\n\n(" + askExtra + ")" : text, attachments: files };
      if (talkTo) payload.employee = "bot:" + talkTo.id;
      askExtra = null;
      var startPage = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";
      var job = HL.jobStart ? HL.jobStart(startPage, text.slice(0, 42)) : null;

      function land(out) {
        settled = true;
        think.done();
        setMood("");
        if (out.reply) add("bot", out.reply, true);
        busy = false;
        input.focus();
        HL.buddy.done();
        if (job) HL.jobDone(job, (out.steps || []).length
          ? "Done — " + text.slice(0, 40) : "Answered", true);

        // The AI asked to open a page. He walks there and the page changes —
        // this is the one place the assistant genuinely drives the app.
        var nav = (out.actions || []).filter(function (a) { return a.type === "navigate"; })[0];
        if (nav && nav.tutorial && HL.tutorial) {
          hidePanel();
          setTimeout(HL.tutorial.start, 400);
          return;
        }
        if (nav) {
          var pts = nav.points || [];
          var here = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0];
          if (pts.length && here === nav.page) { HL.tour(pts); return; }
          HL.buddy.goToPage(nav.page, nav.why);
          if (pts.length) setTimeout(function () { HL.tour(pts); }, 1500);
          return;
        }

        // otherwise refresh only if the user is still where the work landed —
        // never yank them off a different page
        var nowPage = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0];
        if ((out.actions || []).length && nowPage === startPage) HL.navigate();
      }
      function fail(msg) {
        settled = true;
        think.drop();
        setMood("");
        add("bot", "Sorry — " + msg);
        busy = false;
        input.focus();
        HL.buddy.done();
        if (job) HL.jobDone(job, "Couldn't finish: " + text.slice(0, 36), false);
      }

      HL.buddy.think();
      var gotEvent = false;
      HL.stream("/api/chat/stream", payload, function (ev) {
        gotEvent = true;
        if (ev.phase === "model") { think.say("Thinking…"); if (job) HL.jobStep(job, "Thinking…"); HL.buddy.think(); }
        else if (ev.phase === "tool-start") {
          think.say("Working…"); think.start(ev.tool);
          if (job) HL.jobStep(job, ((HL.STEP_LABELS && HL.STEP_LABELS[ev.tool]) || ev.tool.replace(/_/g, " ")) + "…");
          HL.buddy.tool(ev.tool, HL.STEP_LABELS && HL.STEP_LABELS[ev.tool]);
        }
        else if (ev.phase === "step") { think.finish(ev.tool, ev.ok); HL.buddy.step(ev.ok); }
        else if (ev.phase === "done") land(ev);
        else if (ev.phase === "error") fail(ev.error);
      }).then(function () {
        if (!settled) fail("the connection dropped mid-answer.");
      }).catch(function () {
        if (settled) return;
        // the turn already started server-side: re-sending would repeat its tools
        if (gotEvent) { fail("the connection dropped mid-answer. Check what was done before asking again."); return; }
        think.drop();
        HL.post("/api/chat", payload).then(land).catch(function (err) { fail(err.message); });
      });
    });
  };
})();
