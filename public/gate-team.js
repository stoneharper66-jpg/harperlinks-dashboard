/* The six teammates sitting on top of each sign-in style card. */
(function () {
  if (!window.HLChars) return;
  var TEAM = [["bubble", "#EF4444"], ["bean", "#3E7BEA"], ["flame", "#F59E0B"],
              ["sprout", "#22C55E"], ["star", "#E84393"], ["gem", "#8B5CF6"]];
  document.querySelectorAll(".gate-team").forEach(function (box) {
    TEAM.forEach(function (c, i) {
      var s = document.createElement("span");
      s.innerHTML = HLChars.svg(c[0], c[1]);
      box.appendChild(s);
    });
  });
})();
