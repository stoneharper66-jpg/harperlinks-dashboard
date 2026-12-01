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

  /**
   * The setup window for one app.
   * onDone runs after anything that changed the app's state, so the page
   * behind can repaint from the server rather than from what we hoped.
   */
  CS.open = function (id, onDone) {
    return HL.api("/api/apps/" + id).then(function (app) {
      var body = HL.el("div", "conn-body");

      if (app.instructions) body.appendChild(HL.el("p", "conn-how", app.instructions));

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
    var label = app.blockedBy ? "Why not?" : app.configured ? "Manage" : "Connect";
    var b = HL.el("button", "conn-btn" + (app.blockedBy || app.configured ? " ghost" : ""), label);
    b.addEventListener("click", function () { CS.open(app.id, onDone); });
    act.appendChild(b);
    r.appendChild(act);
    return r;
  };

  HL.ConnectorSetup = CS;
})();
