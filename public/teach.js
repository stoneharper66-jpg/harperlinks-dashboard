/* Teach your AI (Settings → AI), Dec 12 round 3.

   One big box: type, paste notes or code, attach a photo or PDF, or talk.
   The AI turns whatever was given into short notes, the owner checks them,
   and only then are they saved. Saved notes can be edited in place, pinned
   or forgotten. Server: POST /api/memory/draft, /api/memory (+ PATCH/DELETE). */
(function () {
  var HL = window.HL;
  if (!HL) return;
  var SIX = ["receptionist", "social", "sales", "support", "web", "manager"];
  var MAX_LEN = 280;
  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var days = Math.floor((Date.now() - d) / 864e5);
    if (days < 1) return "today";
    if (days < 2) return "yesterday";
    if (days < 7) return days + " days ago";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }

  var STARTS = [
    ["How you talk", "When talking to customers, we always "],
    ["Never do", "Never "],
    ["Best customers", "Our best customers are "],
    ["Prices", "Our prices: "],
    ["About you", "About me, the owner: "],
    ["Busy times", "Our busiest times are "],
  ];

  var ICON = {
    pin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    tick: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12 2.6l1.7 4.7 4.7 1.7-4.7 1.7L12 15.4l-1.7-4.7L5.6 9l4.7-1.7z"/></svg>',
  };

  HL.drawTeach = function (mb) {
    mb.innerHTML = "";
    var root = HL.el("div", "tc");
    mb.appendChild(root);

    /* ---------- the composer ---------- */
    /* how it works, in three plain steps */
    var how = HL.el("div", "tc-how");
    [["#3E7BEA", "Tell it", "Type, paste, attach a photo or PDF, or tap the mic."],
     ["#8B5CF6", "Check the notes", "Your AI writes short notes. Fix or untick any."],
     ["#22C55E", "Press Remember", "All six teammates use them from then on."]].forEach(function (s, i) {
      var st = HL.el("div", "tc-hs");
      st.style.setProperty("--c", s[0]);
      st.appendChild(HL.el("em", null, String(i + 1)));
      var tx = HL.el("div");
      tx.appendChild(HL.el("b", null, s[1]));
      tx.appendChild(HL.el("span", null, s[2]));
      st.appendChild(tx);
      how.appendChild(st);
    });
    root.appendChild(how);

    var compWrap = HL.el("div", "tc-comp");
    var bar = HL.promptBar({
      className: "tc-bar",
      placeholder: "Tell your team something to remember…",
      placeholders: [
        "Tell your team something to remember…",
        "Paste your price list, FAQ or notes…",
        "Drop in a photo of your menu or a PDF…",
        "Or tap the mic and just say it…",
      ],
      maxRows: 9,
      sources: [{ name: "Attach a photo or file", attach: true }],
      onSend: function (text, meta) { draft(text, (meta && meta.attachments) || []); },
    });
    compWrap.appendChild(bar);
    var help = HL.el("div", "tc-help");
    help.innerHTML = ICON.spark;
    help.appendChild(HL.el("span", null, "Nothing is saved until you press Remember."));
    compWrap.appendChild(help);
    root.appendChild(compWrap);

    root.appendChild(HL.el("div", "tc-chl", "Not sure what to say? Tap one to start:"));
    var chips = HL.el("div", "tc-chips");
    STARTS.forEach(function (c) {
      var b = HL.el("button", "tc-chip", c[0]);
      b.type = "button";
      b.addEventListener("click", function () {
        var inp = bar.input;
        if (!inp) return;
        inp.value = c[1];
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.focus();
        try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
      });
      chips.appendChild(b);
    });
    root.appendChild(chips);

    var stage = HL.el("div", "tc-stage");   // thinking / review / saved
    root.appendChild(stage);

    var listHead = HL.el("div", "tc-lh");
    var listTitle = HL.el("b", null, "What your team remembers");
    var listCount = HL.el("span", "tc-count", "");
    listHead.appendChild(listTitle);
    listHead.appendChild(listCount);
    root.appendChild(listHead);
    var list = HL.el("div", "tc-list");
    root.appendChild(list);

    /* ---------- AI turns it into notes ---------- */
    function draft(text, attachments) {
      stage.innerHTML = "";
      var think = HL.el("div", "tc-think");
      var dots = HL.el("span", "tc-dots");
      dots.innerHTML = "<i></i><i></i><i></i>";
      think.appendChild(dots);
      think.appendChild(HL.el("span", null, attachments.length ? "Reading what you gave them…" : "Turning that into notes…"));
      stage.appendChild(think);
      if (bar.busy) bar.busy(true);
      HL.post("/api/memory/draft", { text: text, attachments: attachments })
        .then(function (out) { review(out.notes || [], text); })
        .catch(function (e) {
          stage.innerHTML = "";
          stage.appendChild(HL.el("p", "tc-err", e.message || "Couldn't read that. Try again."));
          if (bar.input && !bar.input.value) { bar.input.value = text; bar.input.dispatchEvent(new Event("input", { bubbles: true })); }
        })
        .then(function () { if (bar.busy) bar.busy(false); });
    }

    function review(notes, original) {
      stage.innerHTML = "";
      if (!notes.length) {
        stage.appendChild(HL.el("p", "tc-err", "Nothing in there looked worth remembering. Try saying it as a rule, like “We never discount”."));
        return;
      }
      var card = HL.el("div", "tc-review");
      var h = HL.el("div", "tc-rh");
      h.appendChild(HL.el("b", null, notes.length === 1 ? "Here's the note" : "Here are " + notes.length + " notes"));
      h.appendChild(HL.el("span", null, "Tick the ones to keep. Click any to reword it."));
      card.appendChild(h);
      var rows = [];
      notes.forEach(function (n, i) {
        var r = HL.el("label", "tc-rv");
        r.style.setProperty("--i", i);
        var cb = document.createElement("input");
        cb.type = "checkbox"; cb.checked = true; cb.className = "tc-cb";
        var box = HL.el("span", "tc-cbx");
        box.innerHTML = ICON.tick;
        var ta = document.createElement("textarea");
        ta.className = "tc-rvt";
        ta.rows = 1;
        ta.maxLength = MAX_LEN;
        ta.value = n.text;
        function fit() { ta.style.height = "0px"; ta.style.height = ta.scrollHeight + "px"; }
        ta.addEventListener("input", fit);
        ta.addEventListener("click", function (e) { e.preventDefault(); });   // editing, not toggling
        setTimeout(fit, 0);
        r.appendChild(cb); r.appendChild(box); r.appendChild(ta);
        card.appendChild(r);
        rows.push({ cb: cb, ta: ta, category: n.category });
      });
      var foot = HL.el("div", "tc-rf");
      var discard = HL.el("button", "btn ghost", "Discard");
      discard.type = "button";
      discard.addEventListener("click", function () {
        stage.innerHTML = "";
        if (bar.input && !bar.input.value) { bar.input.value = original; bar.input.dispatchEvent(new Event("input", { bubbles: true })); }
      });
      var save = HL.el("button", "btn tc-save", "Remember " + (notes.length === 1 ? "it" : "these"));
      save.type = "button";
      function label() {
        var n = rows.filter(function (x) { return x.cb.checked && x.ta.value.trim().length >= 3; }).length;
        save.disabled = !n;
        save.textContent = n ? "Remember " + (n === 1 ? "it" : "these " + n) : "Pick at least one";
      }
      rows.forEach(function (x) { x.cb.addEventListener("change", label); x.ta.addEventListener("input", label); });
      label();
      save.addEventListener("click", function () {
        var keep = rows.filter(function (x) { return x.cb.checked && x.ta.value.trim().length >= 3; });
        if (!keep.length) return;
        save.disabled = true; discard.disabled = true;
        save.textContent = "Saving…";
        var ids = [], fails = 0;
        keep.reduce(function (p, x) {
          return p.then(function () {
            return HL.post("/api/memory", { fact: x.ta.value.trim(), category: x.category || "rule" })
              .then(function (o) { if (o && o.record) ids.push(o.record.id); })
              .catch(function () { fails++; });
          });
        }, Promise.resolve()).then(function () {
          if (!ids.length) { save.disabled = false; discard.disabled = false; label(); return; }
          saved(ids.length, fails);
          drawList(ids);
        });
      });
      foot.appendChild(discard);
      foot.appendChild(save);
      card.appendChild(foot);
      stage.appendChild(card);
    }

    /* the "remember" moment: every teammate takes the note */
    function saved(n, fails) {
      stage.innerHTML = "";
      var s = HL.el("div", "tc-saved");
      var faces = HL.el("div", "tc-faces");
      SIX.forEach(function (id, i) {
        var f = HL.el("span", "tc-face");
        f.style.setProperty("--i", i);
        f.innerHTML = (HL.botFace ? HL.botFace(id) : "") + '<b class="tc-fok">' + ICON.tick + "</b>";
        faces.appendChild(f);
      });
      var note = HL.el("span", "tc-flyer");
      note.innerHTML = ICON.tick;
      s.appendChild(note);
      s.appendChild(faces);
      s.appendChild(HL.el("p", null, (n === 1 ? "Saved. " : n + " notes saved. ") + "All six teammates know it now." +
        (fails ? " " + fails + " couldn't be saved." : "")));
      stage.appendChild(s);
      setTimeout(function () {
        s.classList.add("out");
        setTimeout(function () { if (s.parentNode) s.remove(); }, 450);
      }, 3600);
    }

    /* ---------- the saved notes ---------- */
    function drawList(fresh) {
      HL.api("/api/memory").then(function (out) {
        var items = out.items || [];
        listCount.textContent = items.length ? items.length + (items.length === 1 ? " note" : " notes") : "";
        list.innerHTML = "";
        if (!items.length) {
          list.appendChild(HL.el("p", "tc-empty", "Nothing yet. Anything you teach them, or tell them in chat that's worth keeping, shows up here."));
          return;
        }
        items.forEach(function (m) {
          var row = noteRow(m);
          if (fresh && fresh.indexOf(m.id) >= 0) row.classList.add("fresh");
          list.appendChild(row);
        });
      }).catch(function (e) {
        list.innerHTML = "";
        list.appendChild(HL.el("p", "tc-err", e.message || "Couldn't load what they remember."));
      });
    }

    function noteRow(m) {
      var row = HL.el("div", "tc-row" + (m.pinned ? " pinned" : ""));
      var pin = HL.el("button", "tc-ic tc-pin" + (m.pinned ? " on" : ""));
      pin.type = "button";
      pin.innerHTML = ICON.pin;
      pin.title = m.pinned ? "Pinned — kept forever. Click to unpin." : "Pin it so it's never forgotten";
      pin.setAttribute("aria-label", pin.title);
      pin.addEventListener("click", function () {
        pin.disabled = true;
        HL.post("/api/memory/" + m.id, { pinned: !m.pinned }, "PATCH")
          .then(function (o) { m.pinned = o.record.pinned; row.replaceWith(noteRow(m)); })
          .catch(function () { pin.disabled = false; });
      });
      row.appendChild(pin);

      var mid = HL.el("div", "tc-mid");
      var txt = HL.el("button", "tc-txt", m.text);
      txt.type = "button";
      txt.title = "Click to edit";
      txt.addEventListener("mousedown", function (e) { e.preventDefault(); });
      mid.appendChild(txt);
      mid.appendChild(HL.el("span", "tc-meta",
        (m.savedBy === "owner" ? "You added this" : "Your AI picked this up") + " · " + when(m.editedAt || m.at)));
      row.appendChild(mid);

      var del = HL.el("button", "tc-ic tc-del");
      del.type = "button";
      del.innerHTML = ICON.trash;
      del.title = "Forget this";
      del.setAttribute("aria-label", "Forget this");
      row.appendChild(del);

      // edit in place
      txt.addEventListener("click", function () {
        if (row.classList.contains("editing")) return;
        row.classList.add("editing");
        var ta = document.createElement("textarea");
        ta.className = "tc-edit";
        ta.maxLength = MAX_LEN;
        ta.value = m.text;
        function fit() { ta.style.height = "0px"; ta.style.height = ta.scrollHeight + "px"; }
        ta.addEventListener("input", fit);
        var acts = HL.el("div", "tc-eacts");
        var cnt = HL.el("span", "tc-len", "");
        function count() { cnt.textContent = ta.value.length + " / " + MAX_LEN; }
        ta.addEventListener("input", count);
        var cancel = HL.el("button", "btn ghost sm", "Cancel");
        var ok = HL.el("button", "btn sm", "Save");
        cancel.type = ok.type = "button";
        acts.appendChild(cnt); acts.appendChild(cancel); acts.appendChild(ok);
        txt.replaceWith(ta);
        mid.appendChild(acts);
        function grab() {
          if (document.activeElement === ta || !ta.isConnected) return;
          ta.focus({ preventScroll: true });
          try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
        }
        fit(); count(); grab();
        requestAnimationFrame(function () { fit(); grab(); });
        setTimeout(grab, 120);
        function stop() { row.replaceWith(noteRow(m)); }
        cancel.addEventListener("click", stop);
        ta.addEventListener("keydown", function (e) {
          if (e.key === "Escape") { e.stopPropagation(); stop(); }
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ok.click(); }
        });
        ok.addEventListener("click", function () {
          var v = ta.value.trim();
          if (v === m.text) return stop();
          if (v.length < 3) { HL.toast("A note needs a few words.", true); return; }
          ok.disabled = true; ok.textContent = "Saving…";
          HL.post("/api/memory/" + m.id, { text: v }, "PATCH")
            .then(function (o) { m.text = o.record.text; m.editedAt = o.record.editedAt; var n = noteRow(m); n.classList.add("fresh"); row.replaceWith(n); })
            .catch(function (e) { HL.toast(e.message, true); ok.disabled = false; ok.textContent = "Save"; });
        });
      });

      // forget, asked right in the row
      del.addEventListener("click", function () {
        if (row.querySelector(".tc-confirm")) return;
        var c = HL.el("div", "tc-confirm");
        c.appendChild(HL.el("span", null, "Forget this? Your team won't know it any more."));
        var no = HL.el("button", "btn ghost sm", "Keep");
        var yes = HL.el("button", "btn danger sm", "Forget");
        no.type = yes.type = "button";
        no.addEventListener("click", function () { c.remove(); });
        yes.addEventListener("click", function () {
          yes.disabled = true;
          HL.post("/api/memory/" + m.id, {}, "DELETE")
            .then(function () {
              row.classList.add("gone");
              setTimeout(function () { row.remove(); drawList(); }, 280);
            })
            .catch(function () { yes.disabled = false; });
        });
        c.appendChild(no); c.appendChild(yes);
        row.appendChild(c);
        c.scrollIntoView({ block: "nearest", behavior: "smooth" });
        no.focus({ preventScroll: true });
      });
      return row;
    }

    drawList();
  };
})();
