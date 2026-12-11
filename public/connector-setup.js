/* Connecting an app, in one small window.
 *
 * The rule here is that nothing on screen is a guess. "Connected" appears
 * only after the server reached the service with those exact details, and a
 * failure shows what the service itself said, not "Test failed". The old
 * version of this file was never wired to a page at all, which is the real
 * reason none of the API-key connectors ever worked.
 */
(function () {
  var CS = {};

  /* A saved secret is never sent to the browser, so the box shows that one is
     held and leaving it alone keeps it. */
  function fieldInput(f) {
    var el;
    if (f.type === "select") {
      el = HL.select(f.options || [], f.value || f.default || "");
    } else {
      el = HL.input(f.placeholder || f.label, f.value || "");
      if (f.type === "password") el.type = "password";
      if (f.type === "url") el.type = "url";
      if (f.type === "tel") el.type = "tel";
      if (f.secret && f.isSet) el.placeholder = "•••••••• — saved, leave blank to keep";
    }
    el.autocomplete = "off";
    return el;
  }

  function line(text, kind) {
    var el = HL.el("div", "conn-msg" + (kind ? " " + kind : ""), text);
    return el;
  }

  /* ---- "Show me how", step by step ----------------------------------------
     The api-key apps ask a business owner to go spelunking in a developer
     console. A sentence of instructions wasn't enough: each app gets
     numbered steps, and each step draws WHERE to click — a stylised window
     with the menu path lit up. Stylised on purpose: a real screenshot goes
     stale the day the provider redesigns; the shape of "sidebar → this item"
     doesn't. */

  function pathArt(path, field) {
    var W = 340, H = 118, X = 10;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="guide-art" aria-hidden="true">';
    // window chrome
    s += '<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '" rx="10" class="ga-win"/>';
    s += '<circle cx="16" cy="14" r="3.2" class="ga-dot r"/><circle cx="27" cy="14" r="3.2" class="ga-dot y"/><circle cx="38" cy="14" r="3.2" class="ga-dot g"/>';
    // breadcrumb path across the top
    var bx = 54;
    path.forEach(function (p, i) {
      var w = p.length * 6.4 + 18;
      var last = i === path.length - 1;
      s += '<rect x="' + bx + '" y="7" width="' + w + '" height="15" rx="7.5" class="ga-crumb' + (last ? ' hot' : '') + '"/>';
      s += '<text x="' + (bx + w / 2) + '" y="17.5" text-anchor="middle" class="ga-t' + (last ? ' hot' : '') + '">' + p + '</text>';
      bx += w + 4;
      if (!last) { s += '<text x="' + (bx + 1) + '" y="17.5" class="ga-sep">›</text>'; bx += 12; }
    });
    // sidebar with the target row lit
    s += '<rect x="' + X + '" y="32" width="92" height="' + (H - 42) + '" rx="7" class="ga-side"/>';
    for (var i2 = 0; i2 < 4; i2++) {
      var y = 41 + i2 * 18;
      var hot = i2 === 2;
      s += '<rect x="' + (X + 7) + '" y="' + y + '" width="78" height="11" rx="5.5" class="ga-row' + (hot ? ' hot' : '') + '"/>';
      if (hot) s += '<path d="M' + (X + 99) + ' ' + (y + 5.5) + ' l7 -4 v8 z" class="ga-arrow"/>';
    }
    // the content pane with the field to copy
    s += '<rect x="112" y="32" width="' + (W - 122) + '" height="' + (H - 42) + '" rx="7" class="ga-pane"/>';
    if (field) {
      s += '<text x="124" y="56" class="ga-label">' + field + '</text>';
      s += '<rect x="122" y="63" width="' + (W - 160) + '" height="20" rx="6" class="ga-field"/>';
      s += '<text x="132" y="77" class="ga-mono">••••••••••••</text>';
      s += '<rect x="' + (W - 34) + '" y="63" width="20" height="20" rx="6" class="ga-copy"/>';
      s += '<path d="M' + (W - 29) + ' 69 h7 v9 h-7 z M' + (W - 27) + ' 67 h7 v9" class="ga-copy-ic"/>';
    }
    return s + "</svg>";
  }

  /* A phone screen for the steps that happen in the platform's own app:
     the screen's title, its menu rows, and the one to tap lit up with a
     finger mark. Drawn, not screenshotted, for the same reason as above. */
  function phoneArt(ph) {
    var rows = ph.rows || [];
    var W = 190, H = Math.max(190, 70 + rows.length * 32 + 34);
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="guide-phone" aria-hidden="true">';
    s += '<rect x="2" y="2" width="' + (W - 4) + '" height="' + (H - 4) + '" rx="26" class="gp-body"/>';
    s += '<rect x="10" y="10" width="' + (W - 20) + '" height="' + (H - 20) + '" rx="19" class="gp-screen"/>';
    s += '<rect x="' + (W / 2 - 22) + '" y="16" width="44" height="11" rx="5.5" class="gp-notch"/>';
    s += '<text x="' + (W / 2) + '" y="50" text-anchor="middle" class="gp-title">' + esc(ph.title || "") + '</text>';
    s += '<line x1="18" x2="' + (W - 18) + '" y1="60" y2="60" class="gp-line"/>';
    var y = 70;
    rows.forEach(function (r, i) {
      var hot = i === ph.hot;
      var big = ph.button && hot;
      if (big) {
        s += '<rect x="20" y="' + y + '" width="' + (W - 40) + '" height="26" rx="13" class="gp-btn"/>';
        s += '<text x="' + (W / 2 - 8) + '" y="' + (y + 17) + '" text-anchor="middle" class="gp-btn-t">' + esc(r) + '</text>';
      } else {
        s += '<rect x="16" y="' + y + '" width="' + (W - 32) + '" height="26" rx="8" class="gp-row' + (hot ? ' hot' : '') + '"/>';
        s += '<text x="26" y="' + (y + 17) + '" class="gp-t' + (hot ? ' hot' : '') + '">' + esc(r) + '</text>';
        if (!hot) s += '<path d="M' + (W - 30) + ' ' + (y + 9) + ' l4 4 -4 4" class="gp-chev"/>';
      }
      if (hot) {
        var fx = W - 30, fy = y + 13;
        s += '<circle cx="' + fx + '" cy="' + fy + '" r="9" class="gp-tap"/>';
        s += '<circle cx="' + fx + '" cy="' + fy + '" r="4" class="gp-tap-c"/>';
      }
      y += 32;
    });
    return s + "</svg>";
  }
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  // Each step: what to do, and a picture of where. `copy` names the value
  // they're there to collect.
  var GUIDES = {

    /* ---- the socials: get the account ready, then connect it ---- */
    "social-instagram": {
      need: "Instagram only lets apps post to a Professional account (Business or Creator). Personal accounts can't be connected. Switching is free, takes a minute and keeps your posts and followers.",
      steps: [
        { say: "In the Instagram app, open your profile and tap the menu (three lines, top right).", phone: { title: "Your profile", rows: ["Edit profile", "Share profile", "☰  Menu"], hot: 2 } },
        { say: "Tap Account type and tools.", phone: { title: "Settings and activity", rows: ["Saved", "Archive", "Account type and tools", "Close friends"], hot: 2 } },
        { say: "Tap Switch to professional account, then Continue through the screens.", phone: { title: "Account type and tools", rows: ["Switch to professional account"], hot: 0, button: true } },
        { say: "Pick a category that fits, choose Business, and tap Done. Already Business or Creator? Skip to the next step.", phone: { title: "What best describes you?", rows: ["Creator", "Business", "Done"], hot: 1 } },
        { say: "Back here, press Connect on Instagram. Sign in on Instagram's own screen and tap Allow. Your password goes to Instagram, never to us.", path: ["Connections", "Instagram", "Connect"] },
      ],
    },
    "social-tiktok": {
      need: "Personal TikTok accounts can connect, but a Business account works best for posting from an app. Switching is free and keeps your videos and followers.",
      steps: [
        { say: "In the TikTok app, go to Profile and tap the menu (three lines, top right).", phone: { title: "Profile", rows: ["Edit profile", "Share profile", "☰  Menu"], hot: 2 } },
        { say: "Tap Settings and privacy, then Account.", phone: { title: "Settings and privacy", rows: ["Account", "Privacy", "Security"], hot: 0 } },
        { say: "Tap Switch to Business Account, pick a category and tap Next.", phone: { title: "Account", rows: ["User information", "Switch to Business Account"], hot: 1 } },
        { say: "Back here, press Connect on TikTok, log in on TikTok's own screen and tap Authorize.", path: ["Connections", "TikTok", "Connect"] },
      ],
    },
    "social-facebook": {
      need: "We post to a Facebook Page, not a personal profile. You need a Page that you're an admin of.",
      steps: [
        { say: "No Page yet? On Facebook, open the menu and tap Pages, then Create new Page.", phone: { title: "Menu", rows: ["Groups", "Pages", "Marketplace"], hot: 1 } },
        { say: "Give it your business name and a category, then tap Create.", phone: { title: "Create a Page", rows: ["Page name", "Category", "Create Page"], hot: 2, button: true } },
        { say: "Back here, press Connect on Facebook and log in. When it asks which Pages, leave your business Page ticked and keep every permission switched on. Unticking one is the usual reason nothing shows up.", path: ["Connections", "Facebook", "Connect"] },
      ],
    },
    "social-linkedin": {
      need: "Your personal LinkedIn profile works as it is. To post as a company, you need to be an admin of its Company Page.",
      steps: [
        { say: "Posting as a company? On the Company Page, check you're listed as an admin (Admin tools → Manage admins).", phone: { title: "Company Page", rows: ["Page posts", "Analytics", "Admin tools"], hot: 2 } },
        { say: "Press Connect on LinkedIn, sign in on LinkedIn's screen and tap Allow, then pick your profile or the Company Page.", path: ["Connections", "LinkedIn", "Connect"] },
      ],
    },
    "social-youtube": {
      need: "You need a YouTube channel on the Google account you sign in with.",
      steps: [
        { say: "No channel yet? On YouTube, tap your picture, then Create a channel, and follow the steps.", phone: { title: "You", rows: ["Your channel", "Create a channel", "Settings"], hot: 1 } },
        { say: "Press Connect on YouTube, choose that Google account and tap Allow.", path: ["Connections", "YouTube", "Connect"] },
      ],
    },
    "social-google": {
      need: "You need a verified Google Business Profile, and you must be its Owner or a Manager.",
      steps: [
        { say: "Search your business name on Google. If it says 'Own this business?', claim and verify it first.", phone: { title: "Google", rows: ["Your business", "Own this business?", "Verify"], hot: 1 } },
        { say: "Press Connect on Google Business, choose the Google account that manages it, tap Allow and pick the location.", path: ["Connections", "Google Business", "Connect"] },
      ],
    },
    "social-pinterest": {
      need: "Pinterest posting needs a Business account. Switching is free.",
      steps: [
        { say: "In Pinterest, open your profile, then Settings, then Account management.", phone: { title: "Settings", rows: ["Edit profile", "Account management", "Privacy"], hot: 1 } },
        { say: "Tap Convert to a business account and follow the steps.", phone: { title: "Account management", rows: ["Convert to a business account"], hot: 0, button: true } },
        { say: "Press Connect on Pinterest, log in and tap Give access.", path: ["Connections", "Pinterest", "Connect"] },
      ],
    },
    "social-threads": {
      need: "Threads signs in with your Instagram login. Set up your Threads profile in the Threads app first.",
      steps: [
        { say: "Open the Threads app and sign in with Instagram to create your profile.", phone: { title: "Threads", rows: ["Log in with Instagram"], hot: 0, button: true } },
        { say: "Press Connect on Threads, sign in and tap Allow.", path: ["Connections", "Threads", "Connect"] },
      ],
    },
    // Not an app — the fix for the publishing engine's own permissions.
    // Shown to ADMINS when the socials can't finish connecting; customers
    // never see GoHighLevel's name.
    "ghl-scopes": [
      { say: "Open GoHighLevel and go to Settings → Private Integrations in the sub-account.", path: ["Settings", "Private Integrations"], copy: null },
      { say: "Edit the HarperLinks token and tick these scopes: socialplanner/oauth.readonly and socialplanner/oauth.write. (While you're there: the three conversations scopes switch the inbox on for own-location accounts.)", path: ["Private Integrations", "Edit scopes"], copy: null },
      { say: "Saving shows a NEW token — the old one keeps the old permissions. Copy the new one.", path: ["Private Integrations", "Token"], copy: "New token" },
      { say: "Paste it into HQ → Connections → Publishing engine and save. The Connect buttons come back on their own within five minutes.", path: ["HQ", "Connections", "Publishing engine"], copy: null },
    ],
    "google-app": [
      { say: "Open console.cloud.google.com, create (or pick) a project for HarperLinks.", path: ["Google Cloud", "Project"], copy: null },
      { say: "APIs & Services → OAuth consent screen: External, app name HarperLinks, add the calendar scope.", path: ["APIs & Services", "OAuth consent"], copy: null },
      { say: "Credentials → Create credentials → OAuth client ID → Web application. The redirect URI is shown on this connector's form.", path: ["Credentials", "OAuth client ID"], copy: "Client ID" },
      { say: "Copy the Client ID and Client Secret into the form here and save.", path: ["Credentials", "Client secret"], copy: "Client secret" },
    ],
    twilio: [
      { say: "Sign in at console.twilio.com. The front page is your account home.", path: ["Twilio Console"], copy: null },
      { say: "On that first page, find the Account Info box. Copy the Account SID, then press the eye icon and copy the Auth Token.", path: ["Console", "Account Info"], copy: "Account SID" },
      { say: "Your number lives under Phone Numbers → Manage → Active numbers. Copy it with the country code, like +61…", path: ["Phone Numbers", "Manage", "Active numbers"], copy: "Phone number" },
      { say: "Paste all three below and press Test — we check with Twilio before anything is saved.", path: null, copy: null },
    ],
    whatsapp: [
      { say: "Go to developers.facebook.com → My Apps. Open your app, or create one and pick the Business type.", path: ["My Apps", "Your app"], copy: null },
      { say: "Add the WhatsApp product to the app, then open API Setup.", path: ["WhatsApp", "API Setup"], copy: null },
      { say: "That page shows the Phone number ID and the WhatsApp Business Account ID — copy both.", path: ["WhatsApp", "API Setup"], copy: "Phone number ID" },
      { say: "Tokens on that page expire in 24 hours. For one that lasts: Business Settings → System users → create one → Generate token, ticking whatsapp_business_messaging.", path: ["Business Settings", "System users"], copy: "Permanent token" },
    ],
    shopify: [
      { say: "In Shopify admin: Settings → Apps and sales channels → Develop apps.", path: ["Settings", "Apps and sales channels", "Develop apps"], copy: null },
      { say: "Create an app — call it HarperLinks so future-you knows what it is.", path: ["Develop apps", "Create an app"], copy: null },
      { say: "Under Configuration, give the Admin API read access to products and orders, then install the app.", path: ["Configuration", "Admin API scopes"], copy: null },
      { say: "Reveal the Admin API access token — Shopify shows it exactly once — and paste it below with your store address (your-store.myshopify.com).", path: ["API credentials", "Admin API access token"], copy: "Access token" },
    ],
    wordpress: [
      { say: "Log in to your WordPress admin as an administrator and open Users → Profile.", path: ["Users", "Profile"], copy: null },
      { say: "Scroll to Application Passwords. Type HarperLinks as the name and press Add New.", path: ["Profile", "Application Passwords"], copy: null },
      { say: "Copy the password it shows — spaces and all. It appears exactly once.", path: ["Application Passwords"], copy: "Application password" },
      { say: "Paste your site address, your username, and that password below.", path: null, copy: null },
    ],
    videoai: [
      { say: "Open your video provider's dashboard — whichever one you use.", path: ["Your provider"], copy: null },
      { say: "Find API keys under account or developer settings and create one.", path: ["Settings", "API keys"], copy: "API key" },
      { say: "Paste it below, pick the provider from the list, and press Test.", path: null, copy: null },
    ],
  };

  function buildGuide(id) {
    var g0 = GUIDES[id];
    if (!g0) return null;
    var steps = g0.steps || g0;
    var wrap = HL.el("div", "guide-wrap");
    var tog = HL.el("button", "guide-toggle");
    tog.type = "button";
    tog.innerHTML = "Show me how, step by step <svg viewBox='0 0 24 24' width='12' height='12' fill='none' stroke='currentColor' stroke-width='2.4' stroke-linecap='round'><path d='M6 9l6 6 6-6'/></svg>";
    var box = HL.el("div", "guide-box");
    var inner = HL.el("div", "guide-in");
    steps.forEach(function (st, i) {
      var step = HL.el("div", "guide-step");
      var head = HL.el("div", "guide-head");
      head.appendChild(HL.el("span", "guide-num", String(i + 1)));
      head.appendChild(HL.el("p", "guide-say", st.say));
      step.appendChild(head);
      if (st.phone) {
        var ph = HL.el("div", "guide-ph");
        ph.innerHTML = phoneArt(st.phone);
        step.appendChild(ph);
      } else if (st.path && st.path[0] === "Connections" && st.path.length === 3) {
        // the last step happens right here, so draw this page's own row
        var pid = id.replace(/^social-/, "");
        var mock = HL.el("div", "ga-conn");
        var ic = HL.el("span", "ga-conn-ic");
        if (HL.BRAND_ICONS && HL.BRAND_ICONS[pid]) ic.innerHTML = HL.BRAND_ICONS[pid];
        mock.appendChild(ic);
        mock.appendChild(HL.el("b", null, st.path[1]));
        var cb = HL.el("span", "ga-conn-btn", "Connect");
        cb.appendChild(HL.el("i", "ga-conn-tap"));
        mock.appendChild(cb);
        step.appendChild(mock);
      } else if (st.path) {
        var art = HL.el("div");
        art.innerHTML = pathArt(st.path, st.copy);
        step.appendChild(art.firstChild);
      }
      inner.appendChild(step);
    });
    box.appendChild(inner);
    tog.addEventListener("click", function () {
      var open = box.classList.toggle("open");
      tog.classList.toggle("open", open);
    });
    wrap.appendChild(tog);
    wrap.appendChild(box);
    return wrap;
  }

  /** A guide on its own, in a modal — for fixes that aren't an app's form. */
  CS.hasGuide = function (key) { return !!GUIDES[key]; };
  CS.showGuide = function (key, title) {
    var body = HL.el("div", "conn-body");
    var g = buildGuide(key);
    if (!g) return;
    // open it pre-expanded; a "show me how" toggle inside a "fix this"
    // modal would be a button to reach a button
    g.querySelector(".guide-box").classList.add("open");
    g.querySelector(".guide-toggle").style.display = "none";
    var need = GUIDES[key] && GUIDES[key].need;
    if (need) body.appendChild(HL.el("p", "guide-need", need));
    body.appendChild(g);
    HL.modal(title, body);
    var m = document.getElementById("modal");
    if (m) {
      m.classList.toggle("guide-modal", !!need);
      var c = m.querySelector(".m-foot .btn.ghost");
      if (c && need) c.textContent = "Got it";
    }
  };

  /**
   * The setup window for one app.
   * onDone runs after anything that changed the app's state, so the page
   * behind can repaint from the server rather than from what we hoped.
   */
  CS.open = function (id, onDone) {
    return HL.api("/api/apps/" + id).then(function (app) {
      var body = HL.el("div", "conn-body");

      if (app.instructions) body.appendChild(HL.el("p", "conn-how", app.instructions));
      var guide = buildGuide(id);
      if (guide && !app.configured) body.appendChild(guide);

      var msg = HL.el("div", "conn-msgs");
      body.appendChild(msg);
      function say(text, kind, detail) {
        msg.innerHTML = "";
        var el = line(text, kind);
        // What the service literally said, kept but played down — it's the
        // thing that makes a support message useful.
        if (detail) el.appendChild(HL.el("div", "conn-detail", detail));
        msg.appendChild(el);
      }

      if (app.configured) {
        say(app.source === "env"
          ? "Connected — these details are set on the server, not here."
          : "Connected.", "good");
      }
      // Connected, but something it could be doing isn't switched on.
      (app.warnings || []).forEach(function (w) { msg.appendChild(line(w, "warn")); });

      // Something else has to happen first. Say what, and stop.
      if (app.blockedBy) {
        say(app.blockedReason, "bad");
        HL.modal(app.name, body);
        return;
      }

      var foot = HL.el("div", "conn-foot");

      if (app.setupMethod === "oauth") {
        var go = HL.el("button", "btn", app.configured ? "Reconnect " + app.name : "Connect " + app.name);
        go.addEventListener("click", function () {
          // Open the window inside the click or Safari blocks it, then send
          // it to the consent URL once we have one.
          var pop = window.open("about:blank", "hl_oauth_" + id, "width=620,height=760");
          if (!pop) return say("Your browser blocked the sign-in window — allow popups and try again.", "bad");
          go.disabled = true;
          HL.api("/api/apps/" + id + "/oauth-url").then(function (o) {
            pop.location.href = o.url;
            say("Finish signing in on " + app.name + "'s window, then come back.", "");
            // The popup lands on our callback, which closes it. Re-ask the
            // server what actually happened rather than assuming it worked.
            var watch = setInterval(function () {
              if (!pop.closed) return;
              clearInterval(watch);
              go.disabled = false;
              HL.api("/api/apps/" + id).then(function (fresh) {
                say(fresh.configured ? "Connected." : "Not connected — the sign-in didn't complete.", fresh.configured ? "good" : "bad");
                if (onDone) onDone();
              });
            }, 700);
          }).catch(function (e) {
            try { pop.close(); } catch (err) { /* already gone */ }
            go.disabled = false;
            say(e.message, "bad");
          });
        });
        foot.appendChild(go);
      } else {
        var inputs = {};
        (app.fields || []).forEach(function (f) {
          var el = fieldInput(f);
          inputs[f.name] = el;
          body.insertBefore(HL.field(f.label, el), msg);
        });

        function values() {
          var out = {};
          (app.fields || []).forEach(function (f) {
            var v = inputs[f.name].value.trim();
            if (v) out[f.name] = v;
          });
          return out;
        }

        // Everything a required field needs is either typed now or already
        // held. Checking here saves a round trip and a vague error.
        function ready() {
          return (app.fields || []).every(function (f) {
            return f.optional || inputs[f.name].value.trim() || f.isSet;
          });
        }

        var test = HL.el("button", "btn ghost", "Test");
        test.addEventListener("click", function () {
          if (!ready()) return say("Fill in the empty boxes first.", "bad");
          test.disabled = true; test.textContent = "Testing…";
          say("Asking " + app.name + "…", "");
          HL.post("/api/apps/" + id + "/test", { config: values() }).then(function (o) {
            say(o.ok ? o.message : o.error, o.ok ? "good" : "bad", o.detail);
          }).catch(function (e) {
            say(e.message, "bad");
          }).then(function () {
            test.disabled = false; test.textContent = "Test";
          });
        });
        foot.appendChild(test);

        var save = HL.el("button", "btn", app.configured ? "Save changes" : "Connect");
        save.addEventListener("click", function () {
          if (!ready()) return say("Fill in the empty boxes first.", "bad");
          save.disabled = true; save.textContent = "Checking…";
          say("Checking those details with " + app.name + "…", "");
          HL.post("/api/apps/" + id + "/setup", { config: values() }).then(function (o) {
            say(o.message || "Connected.", "good");
            HL.toast(app.name + " connected");
            if (onDone) onDone();
            setTimeout(HL.closeModal, 700);
          }).catch(function (e) {
            // Nothing was stored — the details never passed the check.
            say(e.message, "bad", e.detail);
            save.disabled = false;
            save.textContent = app.configured ? "Save changes" : "Connect";
          });
        });
        foot.appendChild(save);
      }

      if (app.configured && app.source === "saved") {
        var off = HL.el("button", "btn ghost danger", "Disconnect");
        off.style.marginRight = "auto";
        off.addEventListener("click", function () {
          if (!confirm("Disconnect " + app.name + "?")) return;
          off.disabled = true;
          HL.api("/api/apps/" + id, { method: "DELETE" }).then(function (o) {
            HL.toast(o.stillSetByEnv
              ? app.name + " disconnected here — a server setting still covers it"
              : app.name + " disconnected");
            if (onDone) onDone();
            HL.closeModal();
          }).catch(function (e) { say(e.message, "bad"); off.disabled = false; });
        });
        foot.insertBefore(off, foot.firstChild);
      }

      body.appendChild(foot);
      HL.modal(app.name, body);
    }).catch(function (e) {
      HL.toast(e.message, true);
    });
  };

  /* One app, as a row on Connections — the same shape the socials use, so
     the page reads as one list rather than two designs stacked. */
  CS.row = function (app, onDone) {
    var r = HL.el("div", "conn-row" + (app.configured ? " on" : ""));

    var ic = HL.el("div", "conn-ic");
    if (HL.BRAND_ICONS && HL.BRAND_ICONS[app.id]) ic.innerHTML = HL.BRAND_ICONS[app.id];
    else { ic.classList.add("mono"); ic.textContent = app.name.charAt(0); }
    r.appendChild(ic);

    var mid = HL.el("div", "conn-mid");
    var nameRow = HL.el("div", "conn-name", app.name);
    if (app.configured) nameRow.appendChild(HL.el("span", "conn-tick", "\u2713"));
    mid.appendChild(nameRow);

    // One line, and it's never optimistic: blocked says what's in the way,
    // unconnected says what's missing, and a .env credential says so.
    var detail = app.blockedBy ? app.blockedReason
      : app.configured && (app.warnings || []).length ? app.warnings[0]
      : app.configured ? (app.source === "env" ? "Connected \u00b7 set on the server" : "Connected")
      : app.missing.length ? "Needs " + app.missing.join(", ")
      : app.description;
    mid.appendChild(HL.el("div", "conn-sub" + (app.configured && !(app.warnings || []).length ? " live" : ""), detail));
    r.appendChild(mid);

    var act = HL.el("div", "conn-act");
    if (app.blockedBy) {
      // "Why not?" is retired. The reason is already on the row; a button
      // appears only for someone who can actually act on it — the admin
      // gets taken straight to the thing that has to happen first.
      if (HL.user && HL.user.role === "admin") {
        var fix = HL.el("button", "conn-btn ghost", "Fix this");
        fix.addEventListener("click", function () { CS.open(app.blockedBy, onDone); });
        act.appendChild(fix);
      }
    } else {
      var b = HL.el("button", "conn-btn" + (app.configured ? " ghost" : ""),
        app.configured ? "Manage" : "Connect");
      b.addEventListener("click", function () { CS.open(app.id, onDone); });
      act.appendChild(b);
    }
    r.appendChild(act);
    return r;
  };

  HL.ConnectorSetup = CS;
})();
