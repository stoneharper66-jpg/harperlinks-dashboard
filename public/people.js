/* Team logins, roles and the small boxes Settings opens in place (Dec 12, round 3).

   - HL.teamRole(): owner / staff / viewer for whoever is signed in
   - HL.sheet(): a small box that sits on top of Settings (or any page)
   - HL.openTeamBox(): add people with an email, a starting password and a role
   - HL.openBrandBox(): the brand profile, edited without leaving Settings
   - HL.guideTo(): leave Settings for a page and point at the right spot
   - HL.changePassword(): for everyone, including team members
   The server enforces every rule here (server.js, "what each team role may
   do"); this file only keeps people from reaching for things they can't use. */
(function () {
  var HL = window.HL;
  if (!HL) return;

  var ROLES = {
    owner: { label: "Owner", desc: "Everything, including billing and the team" },
    staff: { label: "Staff", desc: "Uses every tool. Can't change billing, settings or the team" },
    viewer: { label: "View only", desc: "Can look at everything, can't change anything" },
  };
  HL.TEAM_ROLES = ROLES;

  HL.teamRole = function () {
    var u = HL.user || {};
    if (u.role === "admin") return "owner";
    return ROLES[u.teamRole] ? u.teamRole : "owner";
  };
  HL.isOwner = function () { return HL.teamRole() === "owner"; };

  // which Settings sections each role sees
  var SECTIONS = {
    owner: null,   // all
    staff: ["appearance", "memory"],
    viewer: ["appearance"],
  };
  HL.canSeeSection = function (sec) {
    var allow = SECTIONS[HL.teamRole()];
    return !allow || allow.indexOf(sec) >= 0;
  };

  function applyRole() {
    var role = HL.teamRole();
    var d = document.documentElement;
    d.classList.toggle("role-staff", role === "staff");
    d.classList.toggle("role-viewer", role === "viewer");
    if (role === "viewer" && !document.getElementById("voBar")) {
      var bar = HL.el("div", "vo-bar");
      bar.id = "voBar";
      bar.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
      bar.appendChild(HL.el("span", null, "View only. You can look around, but changes are switched off for your login."));
      document.body.prepend(bar);
    }
  }
  var buildProfile = HL.buildProfile;
  HL.buildProfile = function () {
    applyRole();
    return buildProfile ? buildProfile.apply(this, arguments) : undefined;
  };

  /* ---------------- the small box ---------------- */
  HL.sheet = function (title, sub, bodyEl, opts) {
    opts = opts || {};
    var veil = HL.el("div", "sh-veil");
    var box = HL.el("div", "sh-box" + (opts.wide ? " wide" : ""));
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", title);
    var head = HL.el("div", "sh-head");
    var ht = HL.el("div", "sh-ht");
    ht.appendChild(HL.el("b", null, title));
    if (sub) ht.appendChild(HL.el("span", null, sub));
    head.appendChild(ht);
    var x = HL.el("button", "sh-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    head.appendChild(x);
    box.appendChild(head);
    var body = HL.el("div", "sh-body");
    body.appendChild(bodyEl);
    box.appendChild(body);
    veil.appendChild(box);
    document.body.appendChild(veil);
    requestAnimationFrame(function () { veil.classList.add("in"); });
    function close() {
      veil.classList.remove("in");
      document.removeEventListener("keydown", esc, true);
      setTimeout(function () { veil.remove(); }, 200);
      if (opts.onClose) opts.onClose();
    }
    function esc(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }
    document.addEventListener("keydown", esc, true);
    x.addEventListener("click", close);
    veil.addEventListener("mousedown", function (e) { if (e.target === veil) close(); });
    return { close: close, body: body, box: box };
  };

  /* ---------------- leave Settings and point at the spot ---------------- */
  HL.guideTo = function (hash, findText) {
    if (HL.closeSettings && document.getElementById("spVeil")) HL.closeSettings();
    setTimeout(function () {
      location.hash = hash;
      if (!findText) return;
      var tries = 0;
      (function look() {
        var view = document.getElementById("view") || document.body;
        var hit = null;
        [].some.call(view.querySelectorAll("h2,h3,h4,b,button,.panel-head,label"), function (n) {
          if ((n.textContent || "").trim().toLowerCase().indexOf(findText.toLowerCase()) === 0) { hit = n.closest(".panel,.card,section,div") || n; return true; }
          return false;
        });
        if (!hit) { if (++tries < 20) setTimeout(look, 150); return; }
        hit.scrollIntoView({ block: "center", behavior: "smooth" });
        hit.classList.add("guide-ring");
        setTimeout(function () { hit.classList.remove("guide-ring"); }, 2600);
      })();
    }, 240);
  };

  /* ---------------- change password ---------------- */
  HL.changePassword = function () {
    var body = HL.el("form", "sh-form");
    var cur = HL.input("Current password"); cur.type = "password"; cur.autocomplete = "current-password";
    var nxt = HL.input("At least 8 characters"); nxt.type = "password"; nxt.autocomplete = "new-password";
    body.appendChild(HL.field("Current password", cur));
    body.appendChild(HL.field("New password", nxt));
    var err = HL.el("p", "sh-err");
    body.appendChild(err);
    var go = HL.el("button", "btn", "Change password");
    go.type = "submit";
    var foot = HL.el("div", "sh-foot");
    foot.appendChild(go);
    body.appendChild(foot);
    var s = HL.sheet("Change password", "You'll stay signed in on this device.", body);
    setTimeout(function () { cur.focus(); }, 60);
    body.addEventListener("submit", function (e) {
      e.preventDefault();
      err.textContent = "";
      if (nxt.value.length < 8) { err.textContent = "The new password needs at least 8 characters."; return; }
      go.disabled = true; go.textContent = "Changing…";
      HL.post("/api/auth/password", { current: cur.value, next: nxt.value })
        .then(function () { s.close(); HL.toast("Password changed"); })
        .catch(function (x) { err.textContent = x.message; go.disabled = false; go.textContent = "Change password"; });
    });
  };

  /* ---------------- team ---------------- */
  function initials(n) {
    return String(n || "?").trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join("") || "?";
  }
  var HUES = ["#0071E3", "#34C759", "#FF9F0A", "#AF52DE", "#FF375F", "#5AC8FA"];
  function hueFor(s) { var h = 0; String(s).split("").forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return HUES[h % HUES.length]; }
  function strongPassword() {
    var words = ["maple", "harbour", "copper", "river", "sunny", "cobalt", "meadow", "pepper", "violet", "summit", "lantern", "breeze"];
    var a = new Uint32Array(3);
    (window.crypto || window.msCrypto).getRandomValues(a);
    var w1 = a[0] % words.length, w2 = a[1] % (words.length - 1);
    if (w2 >= w1) w2++;
    return words[w1] + "-" + words[w2] + "-" + (100 + (a[2] % 900));
  }

  function rolePicker(current, onPick) {
    var wrap = HL.el("div", "tb-roles");
    wrap.setAttribute("role", "radiogroup");
    var chosen = current;
    ["staff", "viewer", "owner"].forEach(function (k) {
      var b = HL.el("button", "tb-role" + (k === current ? " on" : ""));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", k === current ? "true" : "false");
      b.appendChild(HL.el("b", null, ROLES[k].label));
      b.appendChild(HL.el("span", null, ROLES[k].desc));
      b.addEventListener("click", function () {
        chosen = k;
        [].forEach.call(wrap.children, function (c) {
          var on = c === b;
          c.classList.toggle("on", on);
          c.setAttribute("aria-checked", on ? "true" : "false");
        });
        if (onPick) onPick(k);
      });
      wrap.appendChild(b);
    });
    wrap.value = function () { return chosen; };
    return wrap;
  }

  /* The whole team view. Used inside the small box and on #/team. */
  function teamView() {
    var root = HL.el("div", "tb");
    var listEl = HL.el("div", "tb-list");
    var addArea = HL.el("div", "tb-add-area");
    root.appendChild(listEl);
    root.appendChild(addArea);

    function draw() {
      listEl.innerHTML = '<div class="tb-loading">Loading your team…</div>';
      HL.api("/api/team").then(function (out) {
        var owner = out.you && out.you.teamRole === "owner";
        listEl.innerHTML = "";
        (out.members || []).forEach(function (m) { listEl.appendChild(memberRow(m, owner)); });
        (out.roster || []).forEach(function (t) { listEl.appendChild(rosterRow(t, owner)); });
        if (addArea.querySelector(".tb-done, .tb-form")) return;   // keep what they're doing
        addArea.innerHTML = "";
        if (owner && out.canAdd !== false && out.seats) {
          addArea.appendChild(HL.el("p", "tb-note", out.seatsUsed + " of " + out.seats + " seat" + (out.seats > 1 ? "s" : "") + " used on your plan."));
        }
        if (owner && out.canAdd !== false && out.seats && out.seatsUsed >= out.seats) {
          var full = HL.el("p", "tb-note", "Your plan's seats are all in use. ");
          var up = HL.el("a", null, "Move up a plan to add more people"); up.href = "#/billing";
          full.appendChild(up);
          addArea.appendChild(full);
        } else if (owner && out.canAdd !== false) addArea.appendChild(addButton());
        else if (owner) addArea.appendChild(HL.el("p", "tb-note", "Team logins belong to customer accounts. Open a customer's account from HQ to add people there."));
        else addArea.appendChild(HL.el("p", "tb-note", "Only the account owner can add people or change what they can do."));
      }).catch(function (e) {
        listEl.innerHTML = "";
        listEl.appendChild(HL.el("p", "tb-note err", e.message || "Couldn't load your team."));
      });
    }

    function avatar(name) {
      var a = HL.el("span", "tb-av", initials(name));
      a.style.background = hueFor(name);
      return a;
    }

    function memberRow(m, canEdit) {
      var row = HL.el("div", "tb-row");
      row.appendChild(avatar(m.name || m.email));
      var t = HL.el("div", "tb-t");
      var nm = HL.el("b", null, m.name || m.email);
      if (m.isYou) nm.appendChild(HL.el("i", "tb-you", "You"));
      t.appendChild(nm);
      t.appendChild(HL.el("span", null, m.email));
      row.appendChild(t);
      var right = HL.el("div", "tb-r");
      var isAccountOwner = !m.ownerId;
      if (canEdit && !isAccountOwner && !m.isYou) {
        var sel = document.createElement("select");
        sel.className = "tb-sel";
        sel.setAttribute("aria-label", "What " + (m.name || "they") + " can do");
        ["staff", "viewer", "owner"].forEach(function (k) {
          var o = document.createElement("option");
          o.value = k; o.textContent = ROLES[k].label;
          if (k === m.teamRole) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener("change", function () {
          var prev = m.teamRole;
          sel.disabled = true;
          HL.post("/api/team/" + m.id, { role: sel.value }, "PATCH")
            .then(function (r) { m.teamRole = r.member.teamRole; HL.toast((m.name || "They") + " is now " + ROLES[m.teamRole].label.toLowerCase()); })
            .catch(function () { sel.value = prev; })
            .then(function () { sel.disabled = false; });
        });
        right.appendChild(sel);
        right.appendChild(removeBtn(row, m.id, m.name || m.email, "They won't be able to sign in any more."));
      } else {
        right.appendChild(HL.el("span", "tb-pill " + m.teamRole, isAccountOwner ? "Account owner" : ROLES[m.teamRole].label));
      }
      row.appendChild(right);
      return row;
    }

    function rosterRow(t, canEdit) {
      var row = HL.el("div", "tb-row old");
      row.appendChild(avatar(t.name));
      var tx = HL.el("div", "tb-t");
      tx.appendChild(HL.el("b", null, t.name));
      tx.appendChild(HL.el("span", null, (t.email ? t.email + " · " : "") + "listed only, no login"));
      row.appendChild(tx);
      var right = HL.el("div", "tb-r");
      if (canEdit) right.appendChild(removeBtn(row, t.id, t.name, "They'll come off your list."));
      row.appendChild(right);
      return row;
    }

    // remove, with the question asked right there in the row
    function removeBtn(row, id, name, what) {
      var b = HL.el("button", "tb-x");
      b.type = "button";
      b.setAttribute("aria-label", "Remove " + name);
      b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      b.addEventListener("click", function () {
        if (row.querySelector(".tb-confirm")) return;
        var c = HL.el("div", "tb-confirm");
        c.appendChild(HL.el("span", null, "Remove " + name + "? " + what));
        var no = HL.el("button", "btn ghost sm", "Cancel");
        var yes = HL.el("button", "btn danger sm", "Remove");
        no.type = yes.type = "button";
        no.addEventListener("click", function () { c.remove(); });
        yes.addEventListener("click", function () {
          yes.disabled = true;
          HL.post("/api/team/" + id, {}, "DELETE")
            .then(function () { row.classList.add("gone"); setTimeout(draw, 260); HL.toast(name + " removed"); })
            .catch(function () { yes.disabled = false; });
        });
        c.appendChild(no); c.appendChild(yes);
        row.appendChild(c);
        c.scrollIntoView({ block: "nearest", behavior: "smooth" });
        no.focus({ preventScroll: true });
      });
      return b;
    }

    function addButton() {
      var b = HL.el("button", "tb-addbtn");
      b.type = "button";
      b.innerHTML = '<span class="tb-plus">+</span><span><b>Add a person</b><i>They get their own email and password to sign in</i></span>';
      b.addEventListener("click", function () { addArea.innerHTML = ""; addArea.appendChild(addForm()); });
      return b;
    }

    function addForm() {
      var f = HL.el("form", "tb-form");
      f.appendChild(HL.el("h4", null, "Add a person"));
      var grid = HL.el("div", "tb-grid");
      var name = HL.input("Sam Smith");
      var email = HL.input("sam@yourbusiness.com"); email.type = "email"; email.autocomplete = "off";
      grid.appendChild(HL.field("Name", name));
      grid.appendChild(HL.field("Email they'll sign in with", email));
      f.appendChild(grid);
      var pw = HL.input("At least 8 characters", strongPassword());
      pw.autocomplete = "new-password";
      var pwRow = HL.el("div", "tb-pw");
      pwRow.appendChild(pw);
      var gen = HL.el("button", "btn ghost sm", "New one");
      gen.type = "button";
      gen.addEventListener("click", function () { pw.value = strongPassword(); });
      pwRow.appendChild(gen);
      var pwField = HL.field("Starting password", pwRow);
      pwField.appendChild(HL.el("div", "fine", "Give this to them. They can change it after signing in."));
      f.appendChild(pwField);
      f.appendChild(HL.el("label", "tb-lab", "What they can do"));
      var roles = rolePicker("staff");
      f.appendChild(roles);
      var err = HL.el("p", "sh-err");
      f.appendChild(err);
      var foot = HL.el("div", "sh-foot");
      var cancel = HL.el("button", "btn ghost", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", function () { addArea.innerHTML = ""; addArea.appendChild(addButton()); });
      var go = HL.el("button", "btn", "Add person");
      go.type = "submit";
      foot.appendChild(cancel); foot.appendChild(go);
      f.appendChild(foot);
      setTimeout(function () { name.focus(); }, 40);

      f.addEventListener("submit", function (e) {
        e.preventDefault();
        err.textContent = "";
        if (!name.value.trim()) { err.textContent = "Add their name."; name.focus(); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { err.textContent = "That email doesn't look right."; email.focus(); return; }
        if (pw.value.length < 8) { err.textContent = "The password needs at least 8 characters."; pw.focus(); return; }
        go.disabled = true; go.textContent = "Adding…";
        var sent = { name: name.value.trim(), email: email.value.trim(), password: pw.value, role: roles.value() };
        HL.post("/api/team", sent)
          .then(function (r) { addArea.innerHTML = ""; addArea.appendChild(doneCard(r.member, sent.password)); draw(); })
          .catch(function (x) { err.textContent = x.message; go.disabled = false; go.textContent = "Add person"; });
      });
      return f;
    }

    // what to hand the new person
    function doneCard(m, password) {
      var c = HL.el("div", "tb-done");
      var tick = HL.el("span", "tb-tick");
      tick.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>';
      c.appendChild(tick);
      c.appendChild(HL.el("h4", null, (m.name || "They") + " can sign in now"));
      var link = location.origin + "/login.html";
      var dl = HL.el("dl", "tb-dl");
      [["Sign in at", link], ["Email", m.email], ["Password", password], ["Can do", ROLES[m.teamRole].label]].forEach(function (p) {
        dl.appendChild(HL.el("dt", null, p[0]));
        dl.appendChild(HL.el("dd", null, p[1]));
      });
      c.appendChild(dl);
      var row = HL.el("div", "sh-foot");
      var copy = HL.el("button", "btn ghost", "Copy details");
      copy.type = "button";
      copy.addEventListener("click", function () {
        var txt = "You've been added to " + ((HL.user && HL.user.name) || "our") + " HarperLinks.\nSign in at: " + link + "\nEmail: " + m.email + "\nPassword: " + password + "\n(You can change the password after signing in.)";
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
          .then(function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy details"; }, 1600); })
          .catch(function () { HL.toast("Couldn't copy. Select the details instead.", true); });
      });
      var more = HL.el("button", "btn", "Add another");
      more.type = "button";
      more.addEventListener("click", function () { addArea.innerHTML = ""; addArea.appendChild(addForm()); });
      row.appendChild(copy); row.appendChild(more);
      c.appendChild(row);
      return c;
    }

    draw();
    return root;
  }

  HL.openTeamBox = function () {
    HL.sheet("Your team", "People who can sign in to this account, and what each one can do.", teamView(), { wide: true });
  };

  HL.pages.team = {
    title: "My Team",
    render: function () {
      var root = HL.el("div", "tb-page");
      var h = HL.el("div", "tb-page-h");
      h.appendChild(HL.el("h2", null, "Your team"));
      h.appendChild(HL.el("p", null, "People who can sign in to this account, and what each one can do."));
      root.appendChild(h);
      var card = HL.el("div", "tb-card");
      card.appendChild(teamView());
      root.appendChild(card);
      return root;
    },
  };

  /* ---------------- owner-only pages ---------------- */
  // Billing and Referrals belong to the account owner. A team member who
  // lands there (an old link, a typed address) gets a plain note instead.
  ["billing", "referrals"].forEach(function (id) {
    var page = HL.pages[id];
    if (!page || !page.render) return;
    var render = page.render;
    page.render = function () {
      if (HL.isOwner()) return render.apply(this, arguments);
      var box = HL.el("div", "tb-page owner-only");
      box.appendChild(HL.el("h2", null, page.title || "Owner only"));
      box.appendChild(HL.el("p", null, "Only the account owner can see this. Ask them if you need something changed."));
      var back = HL.el("button", "btn ghost", "Back to Home");
      back.type = "button";
      back.addEventListener("click", function () { location.hash = "#/overview"; });
      box.appendChild(back);
      return box;
    };
  });

  /* ---------------- brand profile, in place ---------------- */
  HL.openBrandBox = function () {
    var holder = HL.el("div", "sh-brand");
    holder.appendChild(HL.el("p", "tb-loading", "Loading your brand profile…"));
    HL.sheet("Brand profile", "The voice, audience and words Sage uses for your posts.", holder, { wide: true });
    Promise.all([HL.api("/api/profile"), HL.api("/api/knowledge").catch(function () { return {}; })]).then(function (r) {
      holder.innerHTML = "";
      if (!HL.buildBrand) { holder.appendChild(HL.el("p", "tb-note err", "Couldn't open the brand profile.")); return; }
      holder.appendChild(HL.buildBrand(r[0] || {}, r[1] || {}));
    }).catch(function (e) {
      holder.innerHTML = "";
      holder.appendChild(HL.el("p", "tb-note err", e.message || "Couldn't load it."));
    });
  };
})();
