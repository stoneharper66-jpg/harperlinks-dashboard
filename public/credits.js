/* The credit bar — always visible, on every page.
 *
 *   6,240 / 10,000 credits · resets 1 Dec · at this rate you'll run out ~26 Nov   [Top up]
 *   [██████████████████░░░░░░░░░░]
 *   Sage 41% · Riley 30% · Flynn 12% · Harper 9% · Indi 5% · Darcy 3%
 *
 * It lives between the topbar and the view, outside the element the router
 * wipes, so it survives navigation without re-mounting.
 *
 * Accessibility: the state is never carried by colour alone — the percentage
 * and a word ("Plenty left" / "Getting low" / "Nearly out") are always in the
 * text, the bar is a real progressbar with aria-valuenow, and the whole thing
 * collapses to a readable two-line layout at phone width.
 */
(function () {
  "use strict";
  var HL = window.HL;

  var EMP_NAMES = {
    social: "Sage", sales: "Flynn", receptionist: "Harper",
    support: "Riley", web: "Indi", manager: "Darcy", system: "Reports",
  };

  var data = null;
  var bar = null;

  function fmt(n) { return Number(n || 0).toLocaleString("en-AU"); }
  function day(iso) {
    if (!iso) return null;
    return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  }

  /* Three states. Each has a colour AND a word, so colour is never the only
     signal — that matters for anyone who can't distinguish the greens. */
  // Judged on what's LEFT, which is the number the headline shows and the
  // number the "you're out of credits" notice reads. Judging it on what had
  // been *used* meant a brand-new account — nothing used, nothing granted —
  // read "plenty left (0% used)" directly above "you're out of credits".
  function statusFor(pctLeft) {
    if (pctLeft <= 0) return { key: "red", word: "Empty" };
    if (pctLeft <= 10) return { key: "red", word: "Nearly out" };
    if (pctLeft <= 25) return { key: "amber", word: "Getting low" };
    return { key: "green", word: "Plenty left" };
  }

  /* The quiet form: a number beside the date, clickable, no colour unless
     something is wrong. */
  function showChip(left, allowance, pct, visible) {
    var host = document.querySelector(".topbar-right");
    if (!host) return;
    var chip = document.getElementById("creditChip");
    if (!visible) { if (chip) chip.hidden = true; return; }
    if (!chip) {
      chip = HL.el("button", "credit-chip");
      chip.id = "creditChip";
      chip.type = "button";
      chip.title = "See where your credits went";
      chip.addEventListener("click", function () { location.hash = "#/usage"; });
      host.insertBefore(chip, host.firstChild);
    }
    chip.hidden = false;
    chip.textContent = fmt(left) + " credits";
  }

  HL.mountCreditBar = function () {
    if (document.getElementById("creditBar")) return;
    var host = document.querySelector(".os-main");
    var view = HL.$("view");
    if (!host || !view) return;

    bar = HL.el("div", "credit-bar");
    bar.id = "creditBar";
    bar.hidden = true;
    host.insertBefore(bar, view);

    load();
    // refresh after anything that might have spent credits
    window.addEventListener("hashchange", function () { setTimeout(load, 1200); });
    setInterval(load, 60000);
  };

  function load() {
    return HL.api("/api/credits").then(render).catch(function () {
      if (bar) bar.hidden = true;
    });
  }
  HL.refreshCredits = load;

  function render(d) {
    data = d;
    if (!d || !d.ok) { bar.hidden = true; return; }
    // The team's own account isn't metered, and there's nothing to show before
    // the first grant lands.
    if (HL.user && HL.user.role === "admin") { bar.hidden = true; return; }

    var left = Math.max(0, d.balance || 0);
    var pct = d.allowance ? Math.min(100, Math.round((left / d.allowance) * 100)) : 0;
    var st = statusFor(pct);

    /* A full-width band on every page, for a number that matters about twice
       a month. While there's plenty left it's one quiet figure in the top
       bar; it only grows into the banner when it's worth interrupting for. */
    var quiet = pct > 25;
    showChip(left, d.allowance, pct, quiet);
    if (quiet) { bar.hidden = true; return; }

    bar.hidden = false;
    bar.className = "credit-bar " + st.key;
    bar.innerHTML = "";

    /* ---- the line of facts ---- */
    var top = HL.el("div", "cb-top");

    var nums = HL.el("div", "cb-nums");
    nums.innerHTML = "<b>" + fmt(left) + "</b> / " + fmt(d.allowance) + " credits left";
    top.appendChild(nums);

    var facts = HL.el("div", "cb-facts");
    var bits = [];
    if (d.resetsAt) bits.push("resets " + day(d.resetsAt));
    if (d.runOutAt) bits.push("at this rate you'll run out ~" + day(d.runOutAt));
    // the word, so the colour isn't doing the work on its own
    bits.push(st.word.toLowerCase() + " (" + pct + "% left)");
    facts.textContent = bits.join(" · ");
    top.appendChild(facts);

    var topup = HL.el("button", "cb-topup", "Top up");
    topup.addEventListener("click", openTopup);
    top.appendChild(topup);
    bar.appendChild(top);

    /* ---- the bar itself ---- */
    var track = HL.el("div", "cb-track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(pct));
    track.setAttribute("aria-label",
      fmt(left) + " of " + fmt(d.allowance) + " credits left — " + st.word);
    var fill = HL.el("i");
    fill.style.width = pct + "%";
    track.appendChild(fill);
    bar.appendChild(track);

    /* ---- where the credits went ---- */
    var used = d.used || 0;
    var rows = Object.entries(d.byEmployee || {})
      .filter(function (e) { return e[1] > 0; })
      .sort(function (a, b) { return b[1] - a[1]; });
    if (rows.length && used > 0) {
      var split = HL.el("button", "cb-split");
      split.title = "See every credit, line by line";
      split.innerHTML = rows.map(function (e) {
        return "<span>" + HL.esc(EMP_NAMES[e[0]] || e[0]) + " " +
               Math.round((e[1] / used) * 100) + "%</span>";
      }).join('<i aria-hidden="true">·</i>');
      split.addEventListener("click", function () { location.hash = "#/usage"; });
      bar.appendChild(split);
    }

    /* ---- out of credits ----
       What this says has to match what the server actually does. While
       catalog.FLAGS.enforceCredits is off, credits are counted and nothing
       is ever refused — and this banner still told every customer their
       content, images and website edits were "paused until you top up".
       They weren't. Saying so in red, on every page, is the kind of thing a
       customer finds out is untrue and then stops believing the rest.
       `enforcing` already rides along on /api/credits, so the day that flag
       flips this copy follows it with no second place to remember. */
    if (d.balance <= 0) {
      var msg = HL.el("div", "cb-empty" + (d.enforcing ? "" : " soft"));
      if (!d.enforcing) {
        msg.textContent = "You've used this cycle's credits. Nothing has stopped — your team keeps working — "
          + "and your allowance resets" + (d.resetsAt ? " on " + HL.fmtDay(d.resetsAt) : "") + ". Top up if you want more headroom.";
      } else {
        msg.textContent = d.overdraft > 0
          ? "You're out of credits. Leads, bookings and support replies are still running on your emergency buffer — content and website edits are paused until you top up."
          : "You're out of credits. Leads, bookings and support replies keep running; content, images and website edits are paused until you top up.";
      }
      bar.appendChild(msg);
    }

    maybeAlert(pct, d);
  }

  /* ---- 75% and 90% nudges, once per cycle ---- */
  function maybeAlert(pct, d) {
    if (!d.resetsAt) return;
    var key = "hl-credit-alert-" + d.resetsAt;
    var seen;
    try { seen = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) { seen = {}; }
    var level = pct >= 90 ? "90" : pct >= 75 ? "75" : null;
    if (!level || seen[level]) return;
    seen[level] = true;
    try { localStorage.setItem(key, JSON.stringify(seen)); } catch (e) { /* fine */ }
    HL.toast(level === "90"
      ? "You've used 90% of this month's credits — top up so nothing pauses."
      : "You've used 75% of this month's credits.", level === "90");
  }

  /* ---- one buy path for all three kinds ---- */
  // Top-ups, Launch Packs and add-ons differ only in what the server grants,
  // so they share this. Separate copies is how two of them end up with
  // different error handling and only one of those gets fixed.
  function buy(btn, kind, packId) {
    if (btn.disabled) return;
    btn.disabled = true;
    var was = btn.innerHTML;
    // Stripe builds the page you pay on, so the button says it is working
    // until the browser leaves. Without this it looks dead for the second
    // or two the session takes to come back.
    btn.innerHTML = "<b>Opening…</b>";
    HL.post("/api/billing/checkout", { kind: kind, packId: packId })
      .then(function (out) {
        if (out && out.url) { window.location.href = out.url; return; }
        throw new Error((out && out.error) || "Couldn't start the checkout.");
      }).catch(function (err) {
        btn.disabled = false;
        btn.innerHTML = was;
        // Say the real reason. "Something went wrong" sends whoever is
        // helping them to the wrong place.
        HL.toast(String((err && err.message) || err), true);
      });
  }

  /* ---- buying more ---- */
  // Opened from the credit bar and from the Billing page.
  HL.openTopup = openTopup;
  function openTopup() {
    var body = HL.el("div");
    var lede = HL.el("p", "sec-intro",
      "One-off. Top-up credits never expire while your plan is active, and your oldest credits are always spent first.");
    body.appendChild(lede);
    var grid = HL.el("div", "cb-packs");
    (data.topups || []).forEach(function (t) {
      var b = HL.el("button", "cb-pack");
      var saved = t.yourPrice < t.priceAUD;
      b.innerHTML = "<b>" + fmt(t.credits) + "</b><span>A$" + t.yourPrice.toFixed(2) + "</span>" +
        (saved ? '<i class="cb-save">your ' + data.plan.name + " discount applied</i>" : "");
      b.addEventListener("click", function () { buy(b, "topup", t.id); });
      grid.appendChild(b);
    });
    body.appendChild(grid);

    // The setup work sits under the top-ups rather than on its own page: it
    // is bought from the same place, by the same person, for the same
    // reason — they want more done than this month's credits will cover.
    var more = HL.el("button", "cb-more", "Set-up work and extras \u2192");
    more.addEventListener("click", function () { HL.closeModal(); openPacks(); });
    body.appendChild(more);

    HL.modal("Top up credits", body);
  }

  /* ---- Launch Packs and add-ons ---- */
  HL.openPacks = openPacks;
  function openPacks() {
    var body = HL.el("div");
    body.appendChild(HL.el("p", "sec-intro",
      "One-off work we do for you. The credits it uses are kept separate, so "
      + "setup never eats the allowance you were going to spend on your own month."));

    var wrap = HL.el("div", "cb-loading", "Loading\u2026");
    body.appendChild(wrap);
    HL.modal("Set-up work and extras", body);

    HL.api("/api/billing/catalog").then(function (cat) {
      wrap.innerHTML = "";
      [["Launch Packs", cat.packs, "launch_pack"],
       ["Add-ons", cat.addons, "addon"]].forEach(function (pair) {
        var title = pair[0], items = pair[1] || [], kind = pair[2];
        if (!items.length) return;
        wrap.appendChild(HL.el("h4", "cb-grouphead", title));
        items.forEach(function (it) {
          var row = HL.el("div", "cb-packrow");
          var left = HL.el("div", "cb-packinfo");
          left.appendChild(HL.el("b", null, it.label));
          if (it.includes && it.includes.length) {
            left.appendChild(HL.el("span", null, it.includes.join(" \u00b7 ")));
          }
          left.appendChild(HL.el("i", null, fmt(it.credits) + " credits included"));
          row.appendChild(left);
          var b = HL.el("button", "cb-buy");
          b.innerHTML = "<b>A$" + Number(it.priceAUD).toFixed(0) + "</b>";
          b.addEventListener("click", function () { buy(b, kind, it.id); });
          row.appendChild(b);
          wrap.appendChild(row);
        });
      });
      if (!wrap.children.length) {
        wrap.appendChild(HL.el("p", "sec-intro", "Nothing to buy here just yet."));
      }
    }).catch(function (err) {
      wrap.innerHTML = "";
      wrap.appendChild(HL.el("p", "sec-intro", String((err && err.message) || err)));
    });
  }

  /* ---- the confirm before anything expensive ---- */
  HL.confirmCost = function (action, units) {
    return HL.api("/api/credits/preview?action=" + encodeURIComponent(action) +
                  (units ? "&units=" + units : ""))
      .then(function (out) {
        if (!out.preview) return true;          // cheap enough to just do
        return window.confirm(out.preview.message);
      })
      .catch(function () { return true; });     // never block on a failed check
  };
})();
