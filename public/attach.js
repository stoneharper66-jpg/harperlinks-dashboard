/* HL.attachKit: drag anything into an AI chat.

   One piece shared by every place an AI listens: the Sage panel and Home bar
   (via HL.promptBar), the floating assistant, and the AI Team window. Each
   one hands the kit its chip strip; the kit owns reading the files.

     photos     go up as they are (shrunk if they're over the server's size)
     videos     become one picture of four stills with timestamps, so the AI
                reads it like a storyboard
     PDFs       go up whole; the AI reads the document itself
     text files (.txt .csv .md .json .html …) are read here and travel with
                the message as text
     links      dragged from a browser go into the message, and the AI opens
                them with its read_link tool

   Nothing appears as attached until the server has it, so what you see in
   the strip is what the AI gets. Four files a message, the server's cap. */
(function () {
  "use strict";
  window.HL = window.HL || {};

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

  var TEXT_EXT = /\.(txt|csv|tsv|md|markdown|json|html?|xml|ya?ml|log|rtf|ics|vcf)$/i;
  var MAX_TEXT = 60000;              // characters of one text file the AI gets
  function kindOf(f) {
    if (/^image\//.test(f.type)) return "image";
    if (/^video\//.test(f.type)) return "video";
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name || "")) return "pdf";
    if (/^text\//.test(f.type) || TEXT_EXT.test(f.name || "") || f.type === "application/json") return "text";
    return null;
  }
  function readText(f) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result || "")); };
      r.onerror = function () { no(new Error("Couldn't open " + (f.name || "that file") + ".")); };
      r.readAsText(f);
    });
  }
  // A link dragged out of a browser tab, address bar or page.
  function linkFrom(dt) {
    var u = "";
    try { u = dt.getData("text/uri-list") || dt.getData("URL") || ""; } catch (e) { /* not allowed until drop */ }
    if (!u) { try { u = dt.getData("text/plain") || ""; } catch (e) {} }
    u = String(u).split(/\r?\n/).filter(function (l) { return l && l[0] !== "#"; })[0] || "";
    u = u.trim();
    return /^https?:\/\/\S+$/i.test(u) ? u : "";
  }
  function carries(e) {
    var t = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.types) || []);
    return t.indexOf("Files") >= 0 || t.indexOf("text/uri-list") >= 0 || t.indexOf("text/plain") >= 0;
  }
  HL._dragCarries = carries;

  var ICON_DOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  var ICON_LINK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';

  /**
   * o.strip     element the chips are drawn in (the kit hides it when empty)
   * o.onChange  called whenever what's attached changes
   * o.onLink    (url) a link was dropped; default: chip it
   * o.focus     called after a drop, to put the cursor back in the field
   */
  HL.attachKit = function (o) {
    o = o || {};
    var strip = o.strip;
    var items = [];                  // accepted: {kind,id?,name,text?,url?,fresh}
    var reading = [];                // in flight: {key,kind,preview,name}
    var key = 0;

    function changed() { if (o.onChange) o.onChange(); }
    function remove(it) { items = items.filter(function (x) { return x !== it; }); paint(); }

    function paint() {
      if (!strip) return;
      strip.innerHTML = "";
      strip.hidden = !items.length && !reading.length;
      // Being read: the picture with a light sweeping over it, so it's clear
      // the AI is taking it in. It becomes a normal chip once it's ready.
      reading.forEach(function (p) {
        var chip = HL.el("span", "pbar-att is-reading is-" + p.kind);
        if (p.preview) { var pi = HL.el("img"); pi.src = p.preview; pi.alt = ""; chip.appendChild(pi); }
        else if (p.kind !== "video") { var ic = HL.el("span", "pbar-att-ic"); ic.innerHTML = ICON_DOC; chip.appendChild(ic); }
        chip.appendChild(HL.el("i", "pbar-scan"));
        chip.appendChild(HL.el("b", "pbar-read-t", p.kind === "video" ? "Watching" : "Reading"));
        strip.appendChild(chip);
      });
      items.forEach(function (it) {
        var chip = HL.el("span", "pbar-att is-" + it.kind + (it.fresh ? " is-read" : ""));
        it.fresh = false;
        if (it.kind === "image" || it.kind === "video") {
          var img = HL.el("img"); img.src = "/api/uploads/" + it.id; img.alt = it.name; chip.appendChild(img);
          if (it.kind === "video") chip.appendChild(HL.el("b", "pbar-vid", "▶"));
        } else {
          chip.classList.add("pbar-att-wide");
          var ic2 = HL.el("span", "pbar-att-ic"); ic2.innerHTML = it.kind === "link" ? ICON_LINK : ICON_DOC; chip.appendChild(ic2);
          var nm = it.name;
          if (it.kind === "link") { try { var u = new URL(it.url); nm = u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? u.pathname : ""); } catch (e) {} }
          chip.appendChild(HL.el("span", "pbar-att-name", nm));
          chip.title = it.url || it.name;
        }
        var x = HL.el("button", "pbar-att-x");
        x.type = "button";
        x.innerHTML = "&times;";
        x.setAttribute("aria-label", "Remove " + (it.name || "attachment"));
        x.addEventListener("click", function (ev) { ev.preventDefault(); remove(it); });
        chip.appendChild(x);
        strip.appendChild(chip);
      });
      changed();
    }

    function upload(blob, name) {
      return fetch("/api/uploads", {
        method: "POST",
        headers: { "Content-Type": blob.type || "application/octet-stream", "X-Filename": String(name || "file").replace(/[^\w. ()-]/g, "") },
        body: blob,
      }).then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok) throw new Error(d.error || "Couldn't attach that.");
          return d;
        });
      });
    }

    function take(list) {
      var all = Array.prototype.slice.call(list || []);
      var files = all.filter(kindOf);
      if (!files.length) {
        if (all.length && HL.toast) HL.toast("I can read photos, videos, PDFs, text files and links.", true);
        return;
      }
      if (files.length < all.length && HL.toast) HL.toast("Skipped what I can't read — photos, videos, PDFs, text files and links work.", true);
      var room = 4 - items.length - reading.length;   // the server caps at 4 per turn
      if (room <= 0) { if (HL.toast) HL.toast("Four a message is the limit.", true); return; }
      files.slice(0, room).forEach(function (f) {
        var kind = kindOf(f);
        var p = { key: ++key, kind: kind, name: f.name, preview: kind === "image" ? URL.createObjectURL(f) : null };
        reading.push(p); paint();
        var started = Date.now();
        var job;
        if (kind === "text") {
          job = readText(f).then(function (t) {
            if (!t.trim()) throw new Error((f.name || "That file") + " is empty.");
            var cut = t.length > MAX_TEXT;
            return { kind: "text", name: f.name || "notes.txt", text: cut ? t.slice(0, MAX_TEXT) : t, cut: cut };
          });
        } else if (kind === "video") {
          job = videoSheet(f, function (src) { p.preview = src; paint(); }).then(function (b) {
            return upload(b, (f.name || "video") + " (stills).jpg");
          }).then(function (d) { d.kind = "video"; return d; });
        } else if (kind === "pdf") {
          if (f.size > MAX_UP) job = Promise.reject(new Error("PDFs need to be under 5MB."));
          else job = upload(f.type ? f : new Blob([f], { type: "application/pdf" }), f.name || "document.pdf").then(function (d) { d.kind = "pdf"; return d; });
        } else {
          job = shrink(f).then(function (b) { return upload(b, f.name || "image"); }).then(function (d) { d.kind = "image"; return d; });
        }
        job.then(function (d) {
          // let the read animation finish one pass rather than flash
          setTimeout(function () {
            reading = reading.filter(function (x) { return x !== p; });
            d.fresh = true;
            items.push(d);
            paint();
          }, Math.max(0, 900 - (Date.now() - started)));
        }).catch(function (err) {
          reading = reading.filter(function (x) { return x !== p; });
          paint();
          if (HL.toast) HL.toast(err.message || "Couldn't attach that.", true);
        }).then(function () {
          if (p.preview && kind === "image") setTimeout(function () { URL.revokeObjectURL(p.preview); }, 2000);
        });
      });
    }

    function addLink(url) {
      if (o.onLink) { o.onLink(url); return; }
      if (items.some(function (it) { return it.url === url; })) return;
      items.push({ kind: "link", url: url, name: url, fresh: true });
      paint();
    }

    /* The drop target. While something is dragged over it, it gets
       .ai-ready — the "I'm ready for that" state each chat draws its own way. */
    function drop(el, opt) {
      if (!el || el._hlDrop) return;
      el._hlDrop = true;
      el.classList.add("ai-drop");
      // the "drop it here" card that fades in over the chat
      if (!(opt && opt.hint === false) && !el.querySelector(":scope > .ap-drop-hint")) {
        var h = HL.el("div", "ap-drop-hint");
        h.setAttribute("aria-hidden", "true");
        h.innerHTML = '<span class="ap-drop-ring"></span><b class="ap-drop-t">Drop it here</b><span class="ap-drop-s">Photos, videos, PDFs, files or links</span>';
        el.appendChild(h);
      }
      var depth = 0;
      el.addEventListener("dragenter", function (e) {
        if (!carries(e)) return;
        e.preventDefault(); depth++; el.classList.add("ai-ready");
      });
      el.addEventListener("dragover", function (e) {
        if (!carries(e)) return;
        e.preventDefault(); e.dataTransfer.dropEffect = "copy";
      });
      el.addEventListener("dragleave", function () {
        if (--depth <= 0) { depth = 0; el.classList.remove("ai-ready"); }
      });
      el.addEventListener("drop", function (e) {
        if (!carries(e)) return;
        e.preventDefault(); depth = 0;
        el.classList.remove("ai-ready");
        // nested drop zones (a composer inside a chat panel) both hear the
        // drop: both reset their look, only the innermost takes the file
        if (e._hlTaken) return;
        e._hlTaken = true;
        el.classList.add("ai-got");
        setTimeout(function () { el.classList.remove("ai-got"); }, 650);
        var dt = e.dataTransfer;
        if (dt.files && dt.files.length) take(dt.files);
        else {
          var u = linkFrom(dt);
          if (u) addLink(u);
          else {
            var t = ""; try { t = dt.getData("text/plain"); } catch (er) {}
            if (t && t.trim() && o.onText) o.onText(t.trim());
            else if (HL.toast) HL.toast("I can read photos, videos, PDFs, text files and links.", true);
          }
        }
        if (o.focus) o.focus();
      });
    }

    var kit = {
      take: take,
      drop: drop,
      addLink: addLink,
      busy: function () { return reading.length > 0; },
      count: function () { return items.length; },
      // upload ids the server sends to the AI as pictures / documents
      ids: function () { return items.filter(function (it) { return it.id; }).map(function (it) { return it.id; }); },
      // text files and links travel inside the message itself
      wrap: function (text) {
        var extra = [];
        items.forEach(function (it) {
          if (it.kind === "link") extra.push("Link: " + it.url);
          if (it.kind === "text") extra.push("[File: " + it.name + (it.cut ? " — first part only" : "") + "]\n" + it.text + "\n[end of " + it.name + "]");
        });
        if (!extra.length) return text;
        return (text ? text + "\n\n" : "") + extra.join("\n\n");
      },
      // what a message with only attachments should say
      fallback: function () {
        if (items.some(function (it) { return it.kind === "link"; })) return "Have a look at this link.";
        if (items.some(function (it) { return it.kind === "text" || it.kind === "pdf"; })) return "Have a read of this.";
        return "Have a look at this.";
      },
      // the chips a sent message shows in the transcript
      snapshot: function () { return items.map(function (it) { return { kind: it.kind, id: it.id, name: it.name, url: it.url }; }); },
      clear: function () { items = []; paint(); },
      accept: "image/png,image/jpeg,image/gif,image/webp,video/*,application/pdf,.pdf,text/*,.txt,.csv,.md,.json,.html",
    };
    return kit;
  };

  /* What was sent, shown on the sent message: small thumbs and file names. */
  HL.attachPreview = function (bubble, shown) {
    if (!bubble || !shown || !shown.length) return;
    var row = HL.el("div", "ai-sent");
    shown.forEach(function (it) {
      if (it.id && (it.kind === "image" || it.kind === "video")) {
        var im = HL.el("img"); im.src = "/api/uploads/" + it.id; im.alt = it.name || ""; row.appendChild(im);
      } else {
        var t = HL.el("span", "ai-sent-f");
        t.innerHTML = it.kind === "link" ? ICON_LINK : ICON_DOC;
        var label = it.name || "";
        if (it.kind === "link") { try { label = new URL(it.url).hostname.replace(/^www\./, ""); } catch (e) { label = it.url; } }
        t.appendChild(HL.el("span", null, label));
        row.appendChild(t);
      }
    });
    bubble.insertBefore(row, bubble.firstChild);
  };

  /* A sent message carries its text files and links inside it (see wrap).
     When a transcript is drawn, take them back out: the words go in the
     bubble, the files and links become the little chips above them. */
  HL.splitSent = function (text) {
    var shown = [];
    var t = String(text || "").replace(/\n*\[File: ([^\]\n]+?)(?: — first part only)?\]\n[\s\S]*?\n\[end of [^\]\n]*\]/g, function (_, name) {
      shown.push({ kind: "text", name: name });
      return "";
    });
    t = t.replace(/\n*^Link: (https?:\/\/\S+)$/gm, function (_, url) {
      shown.push({ kind: "link", url: url, name: url });
      return "";
    });
    return { text: t.trim(), shown: shown };
  };
  /* Fill a user bubble from a sent message: words plus chips. */
  HL.fillSent = function (el, text) {
    var s = HL.splitSent(text);
    el.textContent = s.text;
    if (s.shown.length) HL.attachPreview(el, s.shown);
    return el;
  };

  /* A paperclip that opens the file picker for a kit. */
  HL.attachButton = function (kit, cls) {
    var wrap = document.createDocumentFragment();
    var fi = HL.el("input");
    fi.type = "file"; fi.accept = kit.accept; fi.multiple = true; fi.hidden = true;
    fi.addEventListener("change", function () { kit.take(fi.files); fi.value = ""; });
    var b = HL.el("button", cls || "ai-clip");
    b.type = "button";
    b.setAttribute("aria-label", "Attach a file");
    b.title = "Attach — or drag it in";
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg>';
    b.addEventListener("mousedown", function (e) { e.preventDefault(); });
    b.addEventListener("click", function () { fi.click(); });
    wrap.appendChild(fi); wrap.appendChild(b);
    return wrap;
  };

  /* While anything is being dragged anywhere on the page, every AI that can
     take it perks up (body.ai-dragging); the one under the cursor gets
     .ai-ready from its own drop(). */
  var dragDepth = 0, clearT = null;
  function off() { dragDepth = 0; document.body.classList.remove("ai-dragging"); }
  window.addEventListener("dragenter", function (e) {
    if (!carries(e)) return;
    dragDepth++; clearTimeout(clearT);
    document.body.classList.add("ai-dragging");
  });
  window.addEventListener("dragleave", function () {
    if (--dragDepth <= 0) { clearT = setTimeout(off, 60); }
  });
  window.addEventListener("drop", off);
  window.addEventListener("dragend", off);
  // a file dropped outside every chat shouldn't make the browser open it
  window.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) e.preventDefault(); });
  window.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) e.preventDefault(); });
})();
