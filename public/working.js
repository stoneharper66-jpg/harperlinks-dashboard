/* Sidebar "who's working" (Dec 12). While a teammate is doing something, their
   face sits at the end of that page's row in the sidebar, inside a thin outline
   that slowly morphs shape. Comes from /api/working, so it only shows real
   work in progress (an AI turn running, a video rendering). */
(function () {
  if (!window.HL || HL.workingNav) return;
  var NAME = { social: "Sage", sales: "Flynn", receptionist: "Harper", support: "Riley", web: "Indi", manager: "Darcy" };
  var COL = { social: "#22C55E", sales: "#F59E0B", receptionist: "#3E7BEA", manager: "#8B5CF6", support: "#EF4444", web: "#E84393" };
  var last = {};

  function paint(now) {
    last = now || {};
    [].forEach.call(document.querySelectorAll('#sideNav a[data-page]'), function (a) {
      var w = last[a.dataset.page];
      var tag = a.querySelector(".nwork");
      if (!w) { if (tag && !tag.classList.contains("out")) { tag.classList.add("out"); setTimeout(function () { tag.remove(); }, 260); } return; }
      var who = (NAME[w.employee] || "Your team") + " is " + (w.label && w.label !== "Working" ? w.label.toLowerCase() : "working on this");
      if (tag && tag.dataset.emp === w.employee && !tag.classList.contains("out")) { tag.title = who; return; }
      if (tag) tag.remove();
      tag = document.createElement("span");
      tag.className = "nwork";
      tag.dataset.emp = w.employee;
      tag.title = who;
      tag.setAttribute("aria-label", who);
      tag.style.setProperty("--wc", COL[w.employee] || "#0A84FF");
      tag.innerHTML = '<i class="nwork-ring"></i><span class="nwork-face">' + (HL.botFace ? HL.botFace(w.employee) : "") + "</span>";
      a.appendChild(tag);
    });
  }

  function check() {
    if (document.hidden || !document.getElementById("sideNav")) return;
    HL.api("/api/working").then(paint).catch(function () {});
  }
  HL.workingNav = { refresh: check };
  setTimeout(check, 1500);
  setInterval(check, 4000);
  document.addEventListener("visibilitychange", check);
  // the sidebar re-renders on some navigations; put the faces back
  window.addEventListener("hashchange", function () { setTimeout(function () { paint(last); }, 60); });
})();
