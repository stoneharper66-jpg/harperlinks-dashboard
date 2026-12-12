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
  var TICK = '<svg class="u-tick" viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>';
  /* Real UI scenes (Dec 12, round 3): each is a tiny working screen. A cursor
     moves, clicks and types, the result appears, and a teammate reacts.
     Every scene runs on one 6s loop (scenes.css). */
  var CUR = '<svg class="u-cur" viewBox="0 0 14 18"><path d="M1.5 1.5l10.5 7.4-4.8.9 2.9 5.6-2.3 1.2-2.9-5.7-3.4 3.2z"/></svg>';
  function T(text, cls) { return '<span class="u-t ' + (cls || "") + '" style="--n:' + text.length + '">' + text + "</span>"; }
  var CARET = '<i class="u-caret"></i>';
  var ART = {
    profile: '<div class="hs sc-profile"><div class="u-win w">' +
        '<span class="u-lab">Business name</span>' +
        '<div class="u-field f"><span class="u-ph">Your business name</span>' + T("Rosie\u2019s Florist") + CARET + "</div>" +
        '<span class="u-btn b"><span class="s1">Save</span><span class="s2">Saved ' + TICK + "</span></span></div>" +
      F("receptionist", "face") + CUR + "</div>",
    knowledge: '<div class="hs sc-know"><div class="u-win w"><div class="u-field f"><span class="u-ph">yourbusiness.com.au</span>' + T("rosiesflorist.com.au") + CARET + "</div>" +
        '<span class="u-btn b">Read</span><i class="bar"></i></div>' +
      '<span class="u-chip c1">Prices</span><span class="u-chip c2">Hours</span><span class="u-chip c3">FAQs</span>' +
      F("social", "fa f1") + F("sales", "fa f2") + F("support", "fa f3") + CUR + "</div>",
    trade: '<div class="hs sc-trade"><div class="u-win w"><span class="u-lab">Business type</span>' +
        '<div class="u-field sel"><span class="o1">Choose one\u2026</span><span class="o2">Florist</span><i class="chev"></i></div>' +
        '<div class="list"><i>Salon</i><i class="hit">Florist</i><i>Builder</i></div></div>' +
      '<div class="u-win side"><i class="nv"><b></b>Home</i><i class="nv rn"><b></b><span class="o1">Jobs</span><span class="o2">Orders</span></i><i class="nv"><b></b>Customers</i><i class="nv"><b></b>Calendar</i></div>' +
      CUR + "</div>",
    appearance: '<div class="hs sc-look"><div class="u-win w"><div class="dots"><i></i><i></i><i></i></div>' +
        '<div class="aa"><b class="sans">Aa</b><b class="serif">Aa</b></div><i class="ln l1"></i><i class="ln l2"></i>' +
        '<span class="card cd">Default</span><span class="card cs">Serif</span></div>' + CUR + "</div>",
    brand: '<div class="hs sc-brand"><div class="u-win w"><span class="u-lab">Voice</span>' +
        '<div class="u-field f"><span class="u-ph">How you sound</span>' + T("warm and friendly") + CARET + "</div>" +
        '<span class="u-lab l2">Colour</span><div class="sw"><i style="--c:#0071E3"></i><i style="--c:#1D1D1F"></i><i style="--c:#34C759"></i><i style="--c:#FF9F0A"></i><b class="ring"></b></div></div>' +
      '<div class="u-win post"><i class="hd"></i><i class="ln"></i><i class="ln s"></i><i class="pb"></i></div>' +
      F("social", "face") + CUR + "</div>",
    memory: '<div class="hs sc-teach"><div class="u-win comp"><span class="u-ph">Tell your team something\u2026</span>' + T("We never discount") + CARET +
        '<span class="send"><svg viewBox="0 0 24 24"><path d="M12 18V6M7 11l5-5 5 5"/></svg></span></div>' +
      '<div class="note">\u201cWe never discount\u201d</div>' +
      SIX.map(function (id, i) { return '<i class="dot" style="--i:' + i + '"></i>'; }).join("") +
      SIX.map(function (id, i) { return F(id, "tf", "--i:" + i) + '<b class="ok" style="--i:' + i + '">' + TICK + "</b>"; }).join("") +
      CUR + "</div>",
    people: '<div class="hs sc-team"><div class="u-win w">' +
        '<div class="row r1"><i class="av" style="background:#34C759">R</i><b>Rosie</b><span class="pill own">Owner</span></div>' +
        '<div class="row r2"><i class="av" style="background:#0071E3">S</i><b>Sam</b><span class="pill">Staff</span></div>' +
        '<div class="add"><span class="lbl">+ Add a person</span><span class="em">' + T("sam@rosies.com") + CARET + "</span></div></div>" +
      '<div class="u-toast">Sam can sign in ' + TICK + "</div>" + CUR + "</div>",
    "hq-email": '<div class="hs sc-mail"><div class="u-win w"><div class="to"><span class="u-lab">To</span>' + T("bella@cafe.com") + CARET + "</div>" +
        '<i class="ln"></i><i class="ln s"></i><span class="u-btn b">Send</span></div>' +
      '<i class="env"></i><div class="tray"><svg viewBox="0 0 24 24"><path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/></svg><b>1</b></div>' + CUR + "</div>",
    "hq-spend": '<div class="hs sc-spend"><div class="u-win w"><span class="u-lab">AI spend this month</span><b class="big">A$23</b>' +
        '<div class="bars">' + [38, 52, 30, 64, 48, 72, 56].map(function (h, i) { return '<i style="--h:' + h + "%;--i:" + i + '"></i>'; }).join("") + "</div>" +
        '<div class="cap"><span class="o1">Cap A$40</span><span class="o2">Cap A$60</span><i class="knob"></i></div></div>' + CUR + "</div>",
    referrals: '<div class="hs sc-ref"><div class="u-win w"><div class="u-field f">harperlinks.com/r/rosie</div>' +
        '<span class="u-btn b"><span class="s1">Copy</span><span class="s2">Copied</span></span></div>' +
      F("receptionist", "me") + F("sales", "fr") + '<span class="u-chip lk">Your link</span><span class="coin">A$</span><i class="spark"></i>' + CUR + "</div>",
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
