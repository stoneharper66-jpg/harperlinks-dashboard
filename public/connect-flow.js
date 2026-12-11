/* Connecting a social account: the one flow, used by the Connections page
   and by the first-run setup. onDone(true|false) says how it ended, read
   back from the engine, never assumed. */
(function () {
  if (!window.HL) return;
  function connectSocial(it, onDone) {
    onDone = onDone || function () {};
    var status = null;
    function say(msg, bad) {
      HL.toast(msg, bad);
    }
    say("Opening " + it.name + "…");

    // Pop the window FIRST, synchronously inside the click, or Safari
    // blocks it as an unrequested popup. It gets the URL a moment later.
    var pop = window.open("about:blank", "hl_connect_" + it.id,
      "width=620,height=760,menubar=no,toolbar=no");
    if (!pop) {
      HL.toast("Your browser blocked the sign-in window — allow popups for this site and try again.", true);
      return;
    }
    pop.document.write('<p style="font:15px -apple-system;padding:30px;color:#6E6E73">Opening ' +
      HL.esc(it.name) + "'s sign-in…</p>");

    var done = false;
    function onMessage(ev) {
      // GHL's callback page posts back from its own origin. Accept only
      // leadconnector/gohighlevel origins — anything else on the page
      // must not be able to fake a connection.
      // Trust the message by WHERE it came from: our own sign-in window.
      // The page that finishes sign-in isn't always on a leadconnector
      // or gohighlevel address, and when it wasn't, the reply was
      // ignored and nothing happened.
      var d = ev.data || {};
      if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = {}; } }
      var fromPopup = ev.source === pop;
      var fromEngine = /^https:\/\/([a-z0-9-]+\.)*(leadconnectorhq|gohighlevel|msgsndr)\.com$/.test(ev.origin);
      if (!fromPopup && !fromEngine) return;
      if (!d || !d.accountId) return;
      done = true;
      window.removeEventListener("message", onMessage);
      clearInterval(watch);
      try { pop.close(); } catch (e) { /* already gone */ }
      pickPage(it, d.accountId, onDone);
    }
    window.addEventListener("message", onMessage);

    // If they close the window without finishing, say so rather than
    // leaving a spinner running forever.
    var watch = setInterval(function () {
      if (pop.closed && !done) {
        clearInterval(watch);
        window.removeEventListener("message", onMessage);
        HL.toast("Sign-in window closed before " + it.name + " was connected.", true);
        onDone(false);
      }
    }, 700);

    HL.api("/api/connect/" + it.id + "/start")
      .then(function (o) { pop.location.href = o.url; })
      .catch(function (e) {
        clearInterval(watch);
        window.removeEventListener("message", onMessage);
        try { pop.close(); } catch (e2) { /* fine */ }
        HL.toast(e.message, true);
        onDone(false);
      });
  }

  /* Step 3 — which page/channel does it post to? */
  function pickPage(it, accountId, onDone) {
    HL.toast("Signed in — reading your " + it.name + " pages…");
    HL.api("/api/connect/" + it.id + "/accounts/" + encodeURIComponent(accountId))
      .then(function (o) {
        var pages = o.pages || [];
        if (!pages.length) {
          // Say what THIS platform needs, then open its guide, instead of
          // telling a TikTok user to link a Facebook Page.
          var WHY = {
            instagram: "It needs to be a Business or Creator account.",
            facebook: "It needs a Facebook Page you're an admin of, ticked when Facebook asks which Pages.",
            tiktok: "Try switching it to a Business account, then connect again.",
            pinterest: "It needs to be a Pinterest Business account.",
            youtube: "That Google account needs a YouTube channel.",
            google: "That Google account needs to own or manage a verified Business Profile.",
            linkedin: "Sign in with the LinkedIn account you want to post as.",
            threads: "Set up your Threads profile in the Threads app first.",
          };
          HL.toast("That " + it.name + " login came back with nothing we can post to. " + (WHY[it.id] || ""), true);
          if (HL.ConnectorSetup.hasGuide("social-" + it.id)) {
            setTimeout(function () { HL.ConnectorSetup.showGuide("social-" + it.id, "Connecting " + it.name); }, 900);
          }
          return onDone(false);
        }
        if (pages.length === 1) return attach(it, accountId, pages[0], onDone);

        var body = HL.el("div");
        body.appendChild(HL.el("p", "sec-intro", "Which one should your AI team post to?"));
        var chosen = { page: pages[0] };
        var list = HL.el("div", "pick-list");
        pages.forEach(function (p, i) {
          var row = HL.el("button", "pick-row" + (i === 0 ? " on" : ""));
          row.type = "button";
          if (p.avatar) {
            var av = document.createElement("img");
            av.src = p.avatar; av.className = "pick-av"; av.alt = "";
            row.appendChild(av);
          }
          var nm = HL.el("div", "pick-name", p.name);
          if (p.alreadyConnected) nm.appendChild(HL.el("span", "pick-tag", "already connected"));
          row.appendChild(nm);
          row.addEventListener("click", function () {
            chosen.page = p;
            [].forEach.call(list.children, function (c) { c.classList.remove("on"); });
            row.classList.add("on");
          });
          list.appendChild(row);
        });
        body.appendChild(list);
        HL.modal("Connect " + it.name, body, function () {
          return attach(it, accountId, chosen.page, onDone);
        }, "Connect");
      })
      .catch(function (e) { HL.toast(e.message, true); onDone(false); });
  }

  function attach(it, accountId, page, onDone) {
    return HL.post("/api/connect/" + it.id + "/attach", { accountId: accountId, page: page })
      .then(function (o) {
        // o.connected is re-read from the engine, not assumed from the POST
        HL.toast(o.connected
          ? it.name + " connected — " + page.name + " is live."
          : o.reason || "Authorised, but " + it.name + " didn't attach. Try once more, or tell us and we'll look.", !o.connected);
        onDone(!!o.connected);
      })
      .catch(function (e) { HL.toast(e.message, true); onDone(false); });
  }


  /* Apps we hold our own sign-in for (Google Calendar). Same idea: open the
     window inside the click, then ask the server what really happened. */
  function connectApp(id, onDone) {
    onDone = onDone || function () {};
    var pop = window.open("about:blank", "hl_oauth_" + id, "width=620,height=760");
    if (!pop) { HL.toast("Your browser blocked the sign-in window — allow popups and try again.", true); return onDone(false); }
    HL.api("/api/apps/" + id + "/oauth-url").then(function (o) {
      pop.location.href = o.url;
      var watch = setInterval(function () {
        if (!pop.closed) return;
        clearInterval(watch);
        HL.api("/api/apps/" + id).then(function (fresh) { onDone(!!fresh.configured); }, function () { onDone(false); });
      }, 700);
    }).catch(function (e) {
      try { pop.close(); } catch (err) { /* gone */ }
      HL.toast(e.message, true);
      onDone(false);
    });
  }

  HL.connectSocial = connectSocial;
  HL.connectApp = connectApp;
})();
