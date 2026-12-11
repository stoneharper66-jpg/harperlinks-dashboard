/* The chat character on a HarperLinks customer's website.
   Drop-in: <script src="https://YOUR-DASHBOARD/widget.js" data-account="ACCOUNT_ID" defer></script>

   Each business gets its own cut-out character (a motorbike for a bike shop,
   a water drop for a plumber...), chosen by their AI and editable in the dashboard.
   It carries the same physics as the robot in the HarperLinks dashboard: drag
   it, throw it, it bounces off the edges with a squash and lands dizzy.
   Tap it to chat.

   No cookies, no tracking: a random visitor id in localStorage keeps the
   conversation together across page loads, nothing else. */
(function () {
  "use strict";
  var me = document.currentScript;
  if (!me || window.__hlRiley) return;
  window.__hlRiley = true;
  var acct = me.getAttribute("data-account");
  var base = new URL(me.src).origin;
  var preview = me.hasAttribute("data-preview");
  if (!acct) return;

  var KEY = "hlRiley:" + acct;
  var st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  if (!st.v) st.v = Math.random().toString(36).slice(2) + Date.now().toString(36);
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  persist();

  // HarperLinks shows no emojis: strip them from greetings saved before that
  // rule and from anything a model slips in. Visitors' own messages are left alone.
  function noEmoji(t) {
    return String(t || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{FE0F}\u{200D}]/gu, "").replace(/ {2,}/g, " ").trim();
  }
  var look = { name: "Riley", character: "robot", color: "#3E7BEA", greeting: "Hi! How can I help?" };
  var root, ch, wrap, panel, box, form, input, nameEl, avEl;
  var msgs = [], busy = false, pollT = null;

  function css(c) {
    return "" +
    ".hlr *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
    ".hlr-c{position:fixed;left:0;top:0;width:76px;height:76px;border:0;background:none;padding:0;cursor:grab;z-index:2147483000;touch-action:none;transition:transform .25s cubic-bezier(.2,.8,.3,1);-webkit-tap-highlight-color:transparent}" +
    ".hlr-c.drag{cursor:grabbing;transition:none}.hlr-c.fly{transition:none}" +
    ".hlr-w{width:100%;height:100%;display:grid;place-items:center;transform-origin:50% 60%}" +
    ".hlr-w.ease{transition:transform .3s cubic-bezier(.3,1.4,.5,1)}" +
    ".hlr-body{width:72px;height:72px;display:block;transition:transform .15s}" +
    ".hlr-ch{width:100%;height:100%;display:block;overflow:visible;filter:drop-shadow(0 6px 8px rgba(0,0,0,.18))}" +
    ".hlr-ch .face-hurt{display:none}.hlr-c.hurt .hlr-ch .face-hurt{display:inline}.hlr-c.hurt .hlr-ch .face-normal{display:none}" +
    ".hlr-eye{transform-box:fill-box;transform-origin:center;animation:hlrBlink 4.6s infinite}" +
    "@keyframes hlrBlink{0%,93%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}" +
    ".hlr-c:hover .hlr-body{transform:translateY(-3px) rotate(-5deg)}" +
    ".hlr-c.drag .hlr-body{transform:scale(1.1) rotate(7deg)}" +
    ".hlr-c.hit .hlr-body{transform:scale(1.2,.8)}" +
    ".hlr-c.dizzy .hlr-w{animation:hlrDz .6s ease-in-out}" +
    "@keyframes hlrDz{0%,100%{transform:rotate(0)}20%{transform:rotate(-14deg)}45%{transform:rotate(11deg)}70%{transform:rotate(-6deg)}}" +
    ".hlr-c.idle .hlr-w{animation:hlrHop .7s cubic-bezier(.3,1.6,.5,1)}" +
    "@keyframes hlrHop{0%,100%{transform:translateY(0)}40%{transform:translateY(-12px) rotate(-8deg)}}" +
    ".hlr-dot{position:absolute;top:-2px;right:-2px;width:14px;height:14px;border-radius:50%;background:" + c + ";border:2.5px solid #fff;display:none}" +
    ".hlr-c.unread .hlr-dot{display:block}.hlr-dot{top:4px;right:4px}" +
    ".hlr-say{position:fixed;left:0;top:0;z-index:2147483001;pointer-events:none;background:#1A1A1A;color:#fff;font:600 12.5px -apple-system,sans-serif;padding:6px 10px;border-radius:10px;white-space:nowrap}" +
    ".hlr-p{position:fixed;width:360px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - 110px);background:#fff;border-radius:20px;box-shadow:0 24px 60px -12px rgba(0,0,0,.28),0 0 0 1px rgba(0,0,0,.05);z-index:2147482999;display:none;flex-direction:column;overflow:hidden}" +
    ".hlr-p.open{display:flex;animation:hlrIn .22s ease-out}" +
    "@keyframes hlrIn{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}" +
    ".hlr-h{padding:14px 16px;display:flex;align-items:center;gap:11px;border-bottom:1px solid #F0EEEA}" +
    ".hlr-av{width:40px;height:40px;display:block}.hlr-av .hlr-ch{filter:none}.hlr-av .face-hurt{display:none}" +
    ".hlr-h b{display:block;font-size:15px;color:#1A1A1A}.hlr-h small{font-size:12px;color:#22A55B}" +
    ".hlr-x{margin-left:auto;background:none;border:0;font-size:22px;color:#999;cursor:pointer;line-height:1}" +
    ".hlr-m{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;background:#FAFAF8}" +
    ".hlr-g{max-width:82%;padding:9px 13px;border-radius:16px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}" +
    ".hlr-g.riley,.hlr-g.owner{background:#fff;color:#1A1A1A;border:1px solid #EEECE7;align-self:flex-start;border-bottom-left-radius:5px}" +
    ".hlr-g.visitor{background:" + c + ";color:#fff;align-self:flex-end;border-bottom-right-radius:5px}" +
    ".hlr-who{font-size:11px;color:#9A968B;margin:4px 2px -4px}" +
    ".hlr-typing{align-self:flex-start;color:#9A968B;font-size:13px;padding:4px 6px}" +
    ".hlr-f{display:flex;gap:8px;padding:12px;border-top:1px solid #F0EEEA;background:#fff}" +
    ".hlr-f input{flex:1;border:1px solid #E6E3DC;border-radius:999px;padding:10px 15px;font-size:16px;outline:none;min-width:0}" +
    ".hlr-f input:focus{border-color:" + c + "}" +
    ".hlr-f button{border:0;background:" + c + ";color:#fff;border-radius:999px;padding:0 16px;font-weight:600;font-size:14px;cursor:pointer}" +
    ".hlr-n{font-size:10.5px;color:#AAA59A;text-align:center;padding:0 12px 9px;background:#fff}";
  }

  function build() {
    var style = document.createElement("style");
    style.id = "hlr-style";
    style.textContent = css(look.color);
    document.head.appendChild(style);
    root = document.createElement("div");
    root.className = "hlr";
    root.innerHTML =
      '<button class="hlr-c" aria-label="Chat with us"><span class="hlr-w"><span class="hlr-body"></span></span><i class="hlr-dot"></i></button>' +
      '<div class="hlr-p" role="dialog" aria-label="Chat">' +
        '<div class="hlr-h"><div class="hlr-av"></div><div><b></b><small>● Usually replies instantly</small></div><button class="hlr-x" aria-label="Close">×</button></div>' +
        '<div class="hlr-m"></div>' +
        '<form class="hlr-f"><input placeholder="Type your message…" maxlength="1000" aria-label="Message"><button type="submit">Send</button></form>' +
        '<div class="hlr-n">An AI assistant. A person can step in anytime.</div>' +
      "</div>";
    document.body.appendChild(root);
    ch = root.querySelector(".hlr-c"); wrap = root.querySelector(".hlr-w");
    panel = root.querySelector(".hlr-p"); box = root.querySelector(".hlr-m");
    form = root.querySelector(".hlr-f"); input = form.querySelector("input");
    nameEl = root.querySelector(".hlr-h b"); avEl = root.querySelector(".hlr-av");
    applyLook();
    physics();
    root.querySelector(".hlr-x").addEventListener("click", close);
    form.addEventListener("submit", send);
    // the dashboard's live preview re-skins without reloading
    window.addEventListener("message", function (ev) {
      // only the dashboard's own preview frame may re-skin, never a third-party frame on the customer's site
      if (!preview || ev.origin !== base || ev.source !== window.parent) return;
      if (ev.data && ev.data.hlrLook) { look = Object.assign(look, ev.data.hlrLook); applyLook(); }
    });
  }
  function applyLook() {
    var C = window.HLChars;
    // a custom AI-drawn character (cleaned on our server) or one of the templates
    var art = look.character === "custom" && look.svg
      ? String(look.svg).replace(/^<svg\b/, '<svg class="hlr-ch"')
      : (C ? C.svg(look.character, look.color) : "");
    root.querySelector(".hlr-body").innerHTML = art;
    avEl.innerHTML = art;
    nameEl.textContent = look.name;
    ch.setAttribute("aria-label", "Chat with " + look.name);
    document.getElementById("hlr-style").textContent = css(look.color);
    if (panel.classList.contains("open")) draw();
  }

  /* ---------------- physics: the dashboard robot's, ported ---------------- */
  var POS = KEY + ":pos";
  var flight = null, drag = null;
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var LINES = {
    throw_: ["WHEEE!", "aaaAAAH!", "not again!!", "airborne!!"],
    hit: ["ow!", "oof!", "bonk", "ouch."],
    land: ["...where am I?", "I'm fine. totally fine.", "again! again!"],
    pickup: ["hm?", "where we going?", "easy now…"],
    idle: ["need a hand?", "ask me anything!", "hello!"],
  };
  function clamp(x, y) {
    var w = ch.offsetWidth || 68, h = ch.offsetHeight || 68;
    return { x: Math.max(8, Math.min(window.innerWidth - w - 8, x)), y: Math.max(8, Math.min(window.innerHeight - h - 8, y)) };
  }
  function place(x, y) { var p = clamp(x, y); ch.style.left = p.x + "px"; ch.style.top = p.y + "px"; }
  function savePos() { try { localStorage.setItem(POS, JSON.stringify({ x: ch.offsetLeft, y: ch.offsetTop })); } catch (e) {} }
  var lastSay = 0;
  function say(kind, force) {
    var now = Date.now();
    if (!force && now - lastSay < 600) return;
    lastSay = now;
    var pool = LINES[kind]; if (!pool) return;
    var b = document.createElement("div");
    b.className = "hlr-say";
    b.textContent = pool[(Math.random() * pool.length) | 0];
    document.body.appendChild(b);
    var r = ch.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top - 10;
    b.animate([
      { transform: "translate(-50%,-100%) translate(" + cx + "px," + cy + "px) scale(.6)", opacity: 0 },
      { transform: "translate(-50%,-100%) translate(" + cx + "px," + (cy - 12) + "px) scale(1)", opacity: 1, offset: .18 },
      { transform: "translate(-50%,-100%) translate(" + cx + "px," + (cy - 30) + "px) scale(1)", opacity: 1, offset: .75 },
      { transform: "translate(-50%,-100%) translate(" + cx + "px," + (cy - 44) + "px) scale(.92)", opacity: 0 },
    ], { duration: 1150, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = function () { b.remove(); };
  }
  function impact() {
    ch.classList.remove("hit"); void ch.offsetWidth; ch.classList.add("hit");
    setTimeout(function () { ch.classList.remove("hit"); }, 180);
    ch.classList.add("hurt"); clearTimeout(impact.t);
    impact.t = setTimeout(function () { ch.classList.remove("hurt"); }, 450);
    say("hit");
  }
  function commitAt(px, py) {
    ch.style.transition = "none";
    ch.style.left = px + "px"; ch.style.top = py + "px"; ch.style.transform = "";
    void ch.offsetWidth; ch.style.transition = "";
  }
  function stopFlight() {
    if (!flight) return;
    cancelAnimationFrame(flight.raf);
    commitAt(flight.px, flight.py);
    flight = null; ch.classList.remove("fly"); wrap.style.transform = "";
  }
  function settle() {
    var px = flight.px, py = flight.py;
    cancelAnimationFrame(flight.raf); flight = null;
    commitAt(px, py); ch.classList.remove("fly");
    wrap.classList.add("ease"); wrap.style.transform = "rotate(0deg)";
    setTimeout(function () {
      wrap.classList.remove("ease"); wrap.style.transform = "";
      ch.classList.add("dizzy", "hurt"); say("land", true);
      setTimeout(function () { ch.classList.remove("hurt"); }, 700);
      setTimeout(function () { ch.classList.remove("dizzy"); }, 650);
    }, 300);
    savePos();
  }
  function startThrow(vx, vy) {
    close();
    ch.classList.add("fly"); say("throw_", true);
    var ox = ch.offsetLeft, oy = ch.offsetTop, px = ox, py = oy, rot = 0;
    var G = 2600, BOUNCE = .55, DRAG = .1, t0 = performance.now(), last = t0;
    var sp = Math.hypot(vx, vy), MAX = 3200;
    if (sp > MAX) { vx *= MAX / sp; vy *= MAX / sp; }
    function frame(now) {
      var dt = Math.min(.03, (now - last) / 1000); last = now;
      var w = ch.offsetWidth, h = ch.offsetHeight;
      var maxX = window.innerWidth - w - 8, floorY = window.innerHeight - h - 8;
      vy += G * dt; vx *= Math.max(0, 1 - DRAG * dt);
      px += vx * dt; py += vy * dt;
      if (px < 8) { px = 8; vx = -vx * BOUNCE; impact(); }
      if (px > maxX) { px = maxX; vx = -vx * BOUNCE; impact(); }
      if (py < 8) { py = 8; vy = -vy * BOUNCE; impact(); }
      var floor = false;
      if (py >= floorY) {
        py = floorY; floor = true;
        if (vy > 180) { vy = -vy * BOUNCE; vx *= .85; impact(); } else vy = 0;
        vx *= Math.max(0, 1 - 5 * dt);
      }
      rot += vx * dt * .3;
      flight.px = px; flight.py = py;
      ch.style.transform = "translate3d(" + (px - ox) + "px," + (py - oy) + "px,0)";
      var speed = Math.hypot(vx, vy), s = Math.min(.2, speed / 3200 * .22);
      if (floor && vy === 0) s *= .3;
      var th = Math.atan2(vy, vx) * 57.2958;
      wrap.style.transform = "rotate(" + th.toFixed(1) + "deg) scale(" + (1 + s).toFixed(3) + "," + (1 - s).toFixed(3) + ") rotate(" + (rot - th).toFixed(1) + "deg)";
      if ((floor && vy === 0 && Math.abs(vx) < 24) || now - t0 > 7000) { settle(); return; }
      flight.raf = requestAnimationFrame(frame);
    }
    flight = { raf: requestAnimationFrame(frame), px: px, py: py };
  }
  function physics() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(POS) || "null"); } catch (e) {}
    var s = saved || { x: window.innerWidth - 88, y: window.innerHeight - 92 };
    place(s.x, s.y);
    window.addEventListener("resize", function () { place(ch.offsetLeft, ch.offsetTop); if (panel.classList.contains("open")) placePanel(); });
    ch.addEventListener("pointerdown", function (ev) {
      var caught = !!flight; stopFlight();
      drag = { dx: ev.clientX - ch.offsetLeft, dy: ev.clientY - ch.offsetTop, moved: caught, trail: [] };
      ch.setPointerCapture(ev.pointerId); ch.classList.add("drag");
    });
    ch.addEventListener("pointermove", function (ev) {
      if (!drag) return;
      var nx = ev.clientX - drag.dx, ny = ev.clientY - drag.dy;
      if (Math.abs(nx - ch.offsetLeft) > 3 || Math.abs(ny - ch.offsetTop) > 3) { if (!drag.moved) say("pickup"); drag.moved = true; }
      drag.trail.push({ x: nx, y: ny, t: performance.now() });
      if (drag.trail.length > 8) drag.trail.shift();
      place(nx, ny);
      if (panel.classList.contains("open")) placePanel();
    });
    function end(ev) {
      if (!drag) return;
      ch.classList.remove("drag");
      try { ch.releasePointerCapture(ev.pointerId); } catch (e) {}
      var vx = 0, vy = 0, tr = drag.trail, now = performance.now(), old = null;
      for (var i = 0; i < tr.length; i++) if (now - tr[i].t <= 110) { old = tr[i]; break; }
      var cur = tr[tr.length - 1];
      if (old && cur && cur.t > old.t) { vx = (cur.x - old.x) / (cur.t - old.t) * 1000; vy = (cur.y - old.y) / (cur.t - old.t) * 1000; }
      var moved = drag.moved; drag = null;
      if (!moved) { panel.classList.contains("open") ? close() : open(); return; }
      if (!calm && Math.hypot(vx, vy) > 620) { startThrow(vx, vy); return; }
      savePos();
    }
    ch.addEventListener("pointerup", end);
    // keyboard (Enter/Space) fires a click with detail 0; mouse/touch open via pointerup above
    ch.addEventListener("click", function (ev) { if (ev.detail === 0) { panel.classList.contains("open") ? close() : open(); } });
    ch.addEventListener("pointercancel", end);
    // an occasional hop and a hello, only while nobody's chatting
    (function idle() {
      setTimeout(function () {
        if (!flight && !drag && !panel.classList.contains("open") && !document.hidden && !calm) {
          ch.classList.add("idle"); say("idle", true);
          setTimeout(function () { ch.classList.remove("idle"); }, 750);
        }
        idle();
      }, preview ? 6000 : 22000 + Math.random() * 20000);
    })();
  }

  /* ---------------- chat ---------------- */
  function placePanel() {
    var r = ch.getBoundingClientRect(), pw = panel.offsetWidth || 360, ph = panel.offsetHeight || 520;
    var left = Math.min(window.innerWidth - pw - 12, Math.max(12, r.right - pw));
    var top = r.top - ph - 12;
    if (top < 12) top = Math.min(window.innerHeight - ph - 12, r.bottom + 12);
    panel.style.left = left + "px"; panel.style.top = Math.max(12, top) + "px";
  }
  function draw(typing) {
    box.innerHTML = "";
    var list = msgs.length ? msgs : [{ from: "riley", text: look.greeting }];
    var prev = null;
    list.forEach(function (m) {
      if (m.from === "owner" && prev !== "owner") { var w = document.createElement("div"); w.className = "hlr-who"; w.textContent = "The team"; box.appendChild(w); }
      var g = document.createElement("div"); g.className = "hlr-g " + m.from; g.textContent = m.from === "visitor" ? m.text : noEmoji(m.text); box.appendChild(g);
      prev = m.from;
    });
    if (typing) { var t = document.createElement("div"); t.className = "hlr-typing"; t.textContent = look.name + " is typing…"; box.appendChild(t); }
    box.scrollTop = box.scrollHeight;
  }
  function poll() {
    if (!st.c || busy || preview) return;
    fetch(base + "/api/public/chat/" + acct + "?v=" + st.v + "&c=" + st.c).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.messages && d.messages.length !== msgs.length && !busy) {
        msgs = d.messages;
        if (panel.classList.contains("open")) draw(); else ch.classList.add("unread");
      }
    }).catch(function () {});
  }
  function open() {
    panel.classList.add("open"); ch.classList.remove("unread");
    placePanel(); draw(); poll();
    setTimeout(function () { input.focus(); }, 50);
  }
  function close() { if (panel) panel.classList.remove("open"); }
  function send(ev) {
    ev.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    input.value = "";
    msgs.push({ from: "visitor", text: text });
    busy = true; draw(true);
    if (preview) { setTimeout(function () { busy = false; msgs.push({ from: "riley", text: "(This is a preview — on your website I'd answer here.)" }); draw(); }, 600); return; }
    fetch(base + "/api/public/chat/" + acct, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: st.v, chatId: st.c || null, message: text }),
    }).then(function (r) { return r.json(); }).then(function (d) {
      busy = false;
      if (d && d.id) { st.c = d.id; persist(); msgs = d.messages; }
      else msgs.push({ from: "riley", text: (d && d.error) || "Sorry, I couldn't send that. Try again in a moment." });
      draw();
    }).catch(function () { busy = false; msgs.push({ from: "riley", text: "Sorry, I couldn't send that. Try again in a moment." }); draw(); });
  }

  function start() {
    if (!window.HLChars) {
      var cs = document.createElement("script");
      cs.src = base + "/characters.js";
      cs.onload = cs.onerror = function () { if (window.HLChars) start(); };
      document.head.appendChild(cs);
      return;
    }
    var gone = false;
    fetch(base + "/api/public/chat/" + acct + "/look").then(function (r) { if (r.status === 404) gone = true; return r.json(); })
      .then(function (l) { if (l && l.character) look = l; }).catch(function () {})
      .then(function () {
        if (gone && !preview) return;   // cancelled or switched-off account: show nothing
        build();
        if (st.c && !preview) fetch(base + "/api/public/chat/" + acct + "?v=" + st.v + "&c=" + st.c)
          .then(function (r) { return r.json(); }).then(function (d) { if (d && d.messages) msgs = d.messages; }).catch(function () {});
        if (!preview) pollT = setInterval(poll, 8000);
      });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
