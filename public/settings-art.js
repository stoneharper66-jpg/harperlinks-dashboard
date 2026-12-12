/* Settings (Dec 12, round 2): a small looping animation at the top of each
   section and of Referrals, icons in the section list, and the font choice
   (Default or Serif, like Claude's). */
(function () {
  var HL = window.HL;
  if (!HL) return;

  /* ---- font: applied as early as possible on every page load ---- */
  try { if (localStorage.getItem("hl-font") === "serif") document.documentElement.classList.add("font-serif"); } catch (e) {}
  function setFont(f) {
    try { localStorage.setItem("hl-font", f); } catch (e) {}
    document.documentElement.classList.toggle("font-serif", f === "serif");
  }

  function faces(ids) {
    return ids.map(function (id, i) {
      return '<span class="ha-face" style="--i:' + i + '">' + (HL.botFace ? HL.botFace(id) : "") + "</span>";
    }).join("");
  }
  var SIX = ["receptionist", "social", "sales", "support", "web", "manager"];

  function F(id, cls, style) {
    return '<span class="ha-face ' + (cls || "") + '"' + (style ? ' style="' + style + '"' : "") + ">" + (HL.botFace ? HL.botFace(id) : "") + "</span>";
  }
  var TICK = '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>';
  var ART = {
    profile: '<div class="hs"><div class="p-card"><div class="p-av">H</div><i class="p-l l1"></i><i class="p-l l2"></i><i class="p-l l3"></i><span class="p-ok">' + TICK + "</span></div></div>",
    knowledge: '<div class="hs"><div class="k-doc"><i></i><i></i><i></i><i></i><i></i><b class="k-scan"></b></div>' +
      '<span class="k-chip c1">Prices</span><span class="k-chip c2">Hours</span><span class="k-chip c3">FAQs</span>' +
      '<div class="k-team">' + F("social", "f1") + F("sales", "f2") + F("support", "f3") + "</div></div>",
    trade: '<div class="hs"><svg class="t-lines" viewBox="0 0 360 120"><path d="M180 60L70 24"/><path d="M180 60L290 24"/><path d="M180 60L80 98"/><path d="M180 60L282 98"/></svg>' +
      '<div class="t-hub">Your trade</div><span class="t-tag g1">Services</span><span class="t-tag g2">Prices</span><span class="t-tag g3">Service area</span><span class="t-tag g4">Hours</span></div>',
    appearance: '<div class="hs"><div class="a-win"><div class="a-top"><i></i><i></i><i></i><span class="a-sw"><b></b></span></div><div class="a-side"><i></i><i></i><i></i></div>' +
      '<div class="a-main"><i class="w1"></i><i class="w2"></i><i class="w3"></i><span class="a-aa"><b class="sans">Aa</b><b class="serif">Aa</b></span></div></div></div>',
    brand: '<div class="hs"><div class="b-sw"><i style="--c:#0071E3"></i><i style="--c:#1D1D1F"></i><i style="--c:#34C759"></i><i style="--c:#FF9F0A"></i><b class="b-ring"></b></div>' +
      '<div class="b-post"><div class="b-head"></div><i></i><i></i><span class="b-btn"></span></div></div>',
    memory: '<div class="hs"><div class="m-note">\u201cWe never discount\u201d</div>' +
      [0, 1, 2, 3, 4, 5].map(function (i) { return '<i class="m-dot" style="--i:' + i + ";--dx:" + (i * 42 - 105) + 'px"></i>'; }).join("") +
      '<div class="m-team">' + SIX.map(function (id, i) { return F(id, "", "--i:" + i); }).join("") + "</div></div>",
    people: '<div class="hs"><div class="pp-row"><i style="--i:0">S</i><i style="--i:1">T</i><i style="--i:2">J</i><b>+</b></div><div class="pp-pop">Invite sent ' + TICK + "</div></div>",
    "hq-email": '<div class="hs"><div class="e-env"><i class="e-letter"></i><i class="e-flap"></i></div><i class="e-trail t1"></i><i class="e-trail t2"></i><i class="e-trail t3"></i>' +
      '<div class="e-box"><svg viewBox="0 0 24 24"><path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/></svg><b>1</b></div></div>',
    "hq-spend": '<div class="hs"><div class="s-cap"><span>Cap</span></div><div class="s-bars"><i style="--h:38%;--i:0"></i><i style="--h:56%;--i:1"></i><i style="--h:44%;--i:2"></i><i style="--h:70%;--i:3"></i><i style="--h:62%;--i:4"></i><i style="--h:82%;--i:5"></i></div></div>',
    referrals: '<div class="hs"><svg class="r-path" viewBox="0 0 360 120"><path d="M72 52C140 4 220 4 288 52"/><path d="M288 72C220 118 140 118 72 72"/></svg>' +
      F("receptionist", "r-me") + F("sales", "r-fr") + '<span class="r-link">Your link</span><span class="r-ok">' + TICK + '</span><span class="r-coin">A$</span><i class="r-spark"></i></div>',
  };
  HL.settingsArt = function (key) {
    if (!ART[key]) return null;
    var d = HL.el("div", "sp-hero ha-" + key);
    d.setAttribute("aria-hidden", "true");
    d.innerHTML = ART[key];
    return d;
  };

  var ICON = {
    profile: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c.8-3.6 3.6-5.4 7-5.4s6.2 1.8 7 5.4"/>',
    knowledge: '<path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h6"/>',
    trade: '<rect x="4" y="7" width="16" height="12" rx="2"/><path d="M9 7V5h6v2"/>',
    appearance: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
    brand: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><circle cx="12" cy="16" r="3"/>',
    memory: '<path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.6L12 15.6 7.1 18.3l.9-5.6-4-3.9 5.6-.8z"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3 3-4.6 6-4.6s5.4 1.6 6 4.6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.3c2.5.1 4.3 1.6 5 4.7"/>',
    "hq-email": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    "hq-spend": '<path d="M4 18V9M10 18V5M16 18v-6M22 18H2"/>',
  };

  /* After the Settings popup draws a section: icons, header art, font row. */
  function decorate(root) {
    [].forEach.call(root.querySelectorAll(".set-nav-i"), function (b) {
      if (b.querySelector(".sn-ic")) return;
      var p = ICON[b.dataset.sec];
      if (!p) return;
      var s = document.createElement("span");
      s.className = "sn-ic";
      s.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg>";
      b.insertBefore(s, b.firstChild);
    });
    var on = root.querySelector(".set-nav-i.on");
    var pane = root.querySelector(".set-pane");
    if (!on || !pane || pane.querySelector(".sp-hero")) return;
    var art = HL.settingsArt(on.dataset.sec);
    if (art) pane.insertBefore(art, pane.firstChild);
    if (on.dataset.sec === "appearance" && !pane.querySelector(".sp-fonts")) {
      var row = HL.el("div", "sf-row sp-fontrow");
      var l = HL.el("div", "sf-l");
      l.appendChild(HL.el("div", "sf-t", "Font"));
      l.appendChild(HL.el("p", null, "How text looks across your dashboard."));
      row.appendChild(l);
      var c = HL.el("div", "sf-c sp-fonts");
      var cur = document.documentElement.classList.contains("font-serif") ? "serif" : "default";
      [["default", "Default"], ["serif", "Serif"]].forEach(function (f) {
        var b = HL.el("button", "sp-font " + f[0] + (cur === f[0] ? " on" : ""));
        b.type = "button";
        b.appendChild(HL.el("b", null, "Aa"));
        b.appendChild(HL.el("span", null, f[1]));
        b.addEventListener("click", function () {
          setFont(f[0]);
          [].forEach.call(c.children, function (x) { x.classList.toggle("on", x === b); });
        });
        c.appendChild(b);
      });
      row.appendChild(c);
      var card = pane.querySelector(".sf-card") || pane.querySelector(".panel-body") || pane;
      card.insertBefore(row, card.firstChild);
    }
  }
  var mo = new MutationObserver(function () {
    var r = document.querySelector(".sp-body");
    if (r) decorate(r);
  });
  mo.observe(document.body, { childList: true, subtree: true });

  /* Referrals gets its animation too */
  var ref = HL.pages.referrals;
  if (ref) {
    var orig = ref.render;
    ref.render = function () {
      var root = orig();
      var art = HL.settingsArt("referrals");
      if (art) root.insertBefore(art, root.children[2] || null);
      return root;
    };
  }
})();
