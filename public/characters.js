/* The website chat characters: full cut-outs drawn in the same style as the
   HarperLinks dashboard robot (soft gradient body, dark visor face, white
   eyes, an X-eyed "ouch" face for when they hit a wall). One per kind of
   business; any of them can be re-coloured. Shared by the website widget
   and the dashboard's character picker. */
(function () {
  "use strict";
  var n = 0;
  function hex(c) { c = String(c || "#3E7BEA").replace("#", ""); return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16) || 0; }); }
  function mix(a, b, t) {
    var x = hex(a), y = hex(b);
    return "#" + x.map(function (v, i) { return ("0" + Math.round(v + (y[i] - v) * t).toString(16)).slice(-2); }).join("");
  }
  // The face: two slanted pill eyes straight on the body — no visor, no
  // shading. `ink` is white on coloured bodies, near-black on pale ones.
  // The ouch face swaps them for X's.
  var INK = "#fff";
  function face(x, y, w, h, ink) {
    // HarperLinks face: two round dot eyes, and a small smile. The ouch face swaps the eyes for X's; the happy face is ^ ^ and a grin.
    ink = ink || INK;
    var cy = y + h * 0.3, r = Math.max(2.4, h * 0.3);
    var c1 = x + w * 0.3, c2 = x + w * 0.7, k = r * 0.9;
    var sw = Math.max(1.6, h * 0.17), my = y + h * 1.02, mw = w * 0.15;
    function eye(cx) { return '<circle class="hlr-eye px-c" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + ink + '"/>'; }
    function x_(cx) { return 'M' + (cx - k).toFixed(1) + ' ' + (cy - k).toFixed(1) + 'l' + (2 * k).toFixed(1) + ' ' + (2 * k).toFixed(1) + 'M' + (cx + k).toFixed(1) + ' ' + (cy - k).toFixed(1) + 'l' + (-2 * k).toFixed(1) + ' ' + (2 * k).toFixed(1); }
    function arc(cx) { return 'M' + (cx - r).toFixed(1) + ' ' + (cy + r * 0.45).toFixed(1) + 'Q' + cx.toFixed(1) + ' ' + (cy - r * 1.5).toFixed(1) + ' ' + (cx + r).toFixed(1) + ' ' + (cy + r * 0.45).toFixed(1); }
    var mid = x + w / 2;
    var smile = '<path d="M' + (mid - mw).toFixed(1) + ' ' + (my - mw * 0.35).toFixed(1) + 'Q' + mid.toFixed(1) + ' ' + (my + mw * 0.75).toFixed(1) + ' ' + (mid + mw).toFixed(1) + ' ' + (my - mw * 0.35).toFixed(1) + '" stroke="' + ink + '" stroke-width="' + sw.toFixed(1) + '" stroke-linecap="round" fill="none"/>';
    return '<g class="face-normal">' + eye(c1) + eye(c2) + smile + '</g>' +
      '<g class="face-hurt"><path d="' + x_(c1) + x_(c2) + '" stroke="' + ink + '" stroke-width="' + (sw * 1.1).toFixed(1) + '" stroke-linecap="round" fill="none"/></g>' +
      // happy face (shown on hover where a page asks for it): ^ ^ eyes, open grin, rosy cheeks.
      // Hidden inline so every page that doesn't know about it never shows it.
      '<g class="face-happy" style="display:none">' +
        '<path d="' + arc(c1) + arc(c2) + '" stroke="' + ink + '" stroke-width="' + sw.toFixed(1) + '" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
        '<path d="M' + (mid - mw * 1.25).toFixed(1) + ' ' + (my - mw * 0.45).toFixed(1) + 'Q' + mid.toFixed(1) + ' ' + (my + mw * 1.5).toFixed(1) + ' ' + (mid + mw * 1.25).toFixed(1) + ' ' + (my - mw * 0.45).toFixed(1) + 'Z" fill="' + ink + '"/>' +
        '<circle cx="' + (c1 - r * 0.6).toFixed(1) + '" cy="' + (my - mw * 0.1).toFixed(1) + '" r="' + (r * 0.75).toFixed(1) + '" fill="#FF8FB1" opacity=".55"/>' +
        '<circle cx="' + (c2 + r * 0.6).toFixed(1) + '" cy="' + (my - mw * 0.1).toFixed(1) + '" r="' + (r * 0.75).toFixed(1) + '" fill="#FF8FB1" opacity=".55"/>' +
      '</g>' +
      // wink: one dot eye, one ^ eye, a cheeky grin. Hidden unless a page shows it.
      '<g class="face-wink" style="display:none">' + eye(c1) +
        '<path d="' + arc(c2) + '" stroke="' + ink + '" stroke-width="' + sw.toFixed(1) + '" stroke-linecap="round" fill="none"/>' +
        '<path d="M' + (mid - mw * 1.1).toFixed(1) + ' ' + (my - mw * 0.5).toFixed(1) + 'Q' + (mid + mw * 0.2).toFixed(1) + ' ' + (my + mw * 0.9).toFixed(1) + ' ' + (mid + mw * 1.2).toFixed(1) + ' ' + (my - mw * 0.7).toFixed(1) + '" stroke="' + ink + '" stroke-width="' + sw.toFixed(1) + '" stroke-linecap="round" fill="none"/>' +
      '</g>' +
      // wow: big round eyes with a shine, and a little "o" mouth
      '<g class="face-wow" style="display:none">' +
        '<circle cx="' + c1.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (r * 1.35).toFixed(1) + '" fill="' + ink + '"/>' +
        '<circle cx="' + c2.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (r * 1.35).toFixed(1) + '" fill="' + ink + '"/>' +
        '<ellipse cx="' + mid.toFixed(1) + '" cy="' + (my + mw * 0.15).toFixed(1) + '" rx="' + (mw * 0.55).toFixed(1) + '" ry="' + (mw * 0.75).toFixed(1) + '" fill="' + ink + '"/>' +
      '</g>';
  }
  function wheel(cx, cy, r) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#1D1D20"/><circle cx="' + cx + '" cy="' + cy + '" r="' + r * 0.48 + '" fill="#A7ADB5"/><circle cx="' + cx + '" cy="' + cy + '" r="' + r * 0.18 + '" fill="#3A3A40"/>';
  }

  var C = {
    /* the six dashboard teammates — our own shapes */
    bean: { label: "Bean", draw: function (g) {
      return '<path d="M14 18 Q14 6 28 6 L38 6 Q54 6 54 22 L54 40 Q54 58 36 58 L28 58 Q10 58 10 40 Z" fill="' + g + '"/>' + face(18, 22, 30, 15); } },
    sprout: { label: "Sprout", draw: function (g, c, d) {
      return '<path d="M32 22 Q30 10 40 4 Q44 14 34 22Z" fill="' + d + '"/><circle cx="32" cy="40" r="21" fill="' + g + '"/>' + face(18, 33, 28, 14); } },
    flame: { label: "Flame", draw: function (g) {
      return '<path d="M32 3 Q38 14 46 20 Q56 28 56 40 Q56 60 32 60 Q8 60 8 40 Q8 30 16 22 Q18 32 24 32 Q22 16 32 3Z" fill="' + g + '"/>' + face(18, 38, 28, 13.5); } },
    gem: { label: "Gem", draw: function (g) {
      return '<path d="M20 6 L44 6 Q48 6 50 9 L60 26 Q62 30 59 34 L36 59 Q32 63 28 59 L5 34 Q2 30 4 26 L14 9 Q16 6 20 6Z" fill="' + g + '"/>' + face(18, 20, 28, 14); } },
    bubble: { label: "Speech bubble", draw: function (g) {
      return '<path d="M16 6 L48 6 Q60 6 60 18 L60 38 Q60 50 48 50 L30 50 L16 60 L18 50 L16 50 Q4 50 4 38 L4 18 Q4 6 16 6Z" fill="' + g + '"/>' + face(16, 20, 32, 15); } },
    star: { label: "Star", draw: function (g) {
      return '<path d="M32 4 Q35 4 37 9 L41.5 20 L53 21 Q59 22 56 27 L47.5 35.5 L50.5 48 Q51.5 54 46 52 L32 45 L18 52 Q12.5 54 13.5 48 L16.5 35.5 L8 27 Q5 22 11 21 L22.5 20 L27 9 Q29 4 32 4Z" fill="' + g + '"/>' + face(21, 25, 22, 12.5); } },
    robot: { label: "Robot", draw: function (g, c, d) {
      return '<line x1="32" y1="5" x2="32" y2="13" stroke="' + d + '" stroke-width="2.6" stroke-linecap="round"/><circle cx="32" cy="5" r="3.4" fill="' + c + '"/>' +
        '<rect x="15" y="50" width="10" height="9" rx="4" fill="' + d + '"/><rect x="39" y="50" width="10" height="9" rx="4" fill="' + d + '"/>' +
        '<rect x="6" y="12" width="52" height="41" rx="17" fill="' + g + '"/>' + face(14, 23, 36, 17); } },
    moto: { label: "Motorbike", draw: function (g, c, d) {
      return wheel(14, 49, 11) + wheel(50, 49, 11) +
        '<path d="M48 22 L52 13 L59 12" stroke="#26262A" stroke-width="3.2" stroke-linecap="round" fill="none"/>' +
        '<rect x="24" y="19" width="20" height="7" rx="3.5" fill="#26262A"/>' +
        '<path d="M7 41 L16 30 Q20 24 28 24 L44 24 Q51 24 55 31 L59 38 Q60 43 55 43 L10 43 Q5 43 7 41Z" fill="' + g + '"/>' +
        '<circle cx="57" cy="31" r="3.2" fill="#FFE27A"/>' + face(21, 28, 22, 11); } },
    car: { label: "Car", draw: function (g, c, d) {
      return '<path d="M4 44 Q4 34 12 33 L18 33 L24 22 Q26 18 31 18 L42 18 Q46 18 48 22 L54 33 Q60 34 60 42 L60 46 Q60 49 57 49 L7 49 Q4 49 4 46Z" fill="' + g + '"/>' +
        wheel(17, 49, 8.5) + wheel(47, 49, 8.5) + '<circle cx="57.5" cy="40" r="2.4" fill="#FFE27A"/>' + face(24, 22, 22, 10.5); } },
    drop: { label: "Water drop", draw: function (g) {
      return '<path d="M32 3 C32 3 11 28 11 41 A21 21 0 0 0 53 41 C53 28 32 3 32 3Z" fill="' + g + '"/>' +
        '<ellipse cx="22" cy="31" rx="3" ry="6.5" fill="#fff" opacity=".45" transform="rotate(25 22 31)"/>' + face(19, 36, 26, 12); } },
    bolt: { label: "Lightning", draw: function (g) {
      return '<path d="M38 2 L12 37 L28 37 L22 62 L53 24 L36 24 L45 2Z" stroke-linejoin="round" fill="' + g + '"/>' + face(21, 25, 22, 10); } },
    cup: { label: "Coffee cup", draw: function (g, c, d) {
      return '<path d="M24 15 q-3.5 -4 0 -8 M32 13 q-3.5 -4 0 -8 M40 15 q-3.5 -4 0 -8" stroke="#C9C4B8" stroke-width="2.4" stroke-linecap="round" fill="none"/>' +
        '<path d="M50 30 Q62 30 60 40 Q58 48 48 46" stroke="' + d + '" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
        '<path d="M12 24 L52 24 L48 56 Q47 60 43 60 L21 60 Q17 60 16 56Z" fill="' + g + '"/><rect x="10" y="20" width="44" height="7" rx="3.5" fill="' + d + '"/>' + face(20, 33, 24, 11); } },
    cupcake: { label: "Cupcake", draw: function (g, c, d) {
      return '<path d="M14 37 L50 37 L45 60 L19 60Z" fill="#F3E3C9"/><path d="M22 38 L24 59 M32 38 V59 M42 38 L40 59" stroke="#E0C9A6" stroke-width="1.6"/>' +
        '<path d="M10 39 Q7 27 19 26 Q21 14 32 16 Q43 12 46 24 Q58 25 54 39Z" fill="' + g + '"/><circle cx="32" cy="11" r="4.2" fill="#E5484D"/>' + face(21, 42, 22, 10, "#1A1A1A"); } },
    dog: { label: "Dog", draw: function (g, c, d) {
      return '<ellipse cx="13" cy="24" rx="7" ry="13" fill="' + d + '" transform="rotate(-18 13 24)"/><ellipse cx="51" cy="24" rx="7" ry="13" fill="' + d + '" transform="rotate(18 51 24)"/>' +
        '<circle cx="32" cy="35" r="23" fill="' + g + '"/><ellipse cx="32" cy="48" rx="11" ry="8" fill="#fff" opacity=".85"/><ellipse cx="32" cy="44" rx="4" ry="2.8" fill="#1D1D20"/>' + face(17, 26, 30, 11.5); } },
    house: { label: "House", draw: function (g, c, d) {
      return '<rect x="43" y="9" width="7" height="14" rx="1.5" fill="' + d + '"/><path d="M32 5 L3 30 L61 30Z" stroke-linejoin="round" stroke="' + d + '" stroke-width="3" fill="' + d + '"/>' +
        '<rect x="10" y="27" width="44" height="33" rx="5" fill="' + g + '"/><rect x="27" y="45" width="10" height="15" rx="2.5" fill="' + d + '"/>' + face(16, 32, 32, 10.5); } },
    plant: { label: "Plant", draw: function (g, c, d) {
      return '<ellipse cx="21" cy="21" rx="8" ry="15" fill="' + g + '" transform="rotate(-32 21 21)"/><ellipse cx="43" cy="21" rx="8" ry="15" fill="' + g + '" transform="rotate(32 43 21)"/><ellipse cx="32" cy="15" rx="7.5" ry="14" fill="' + g + '"/>' +
        '<path d="M14 36 L50 36 L45 60 L19 60Z" fill="#C9774E"/><rect x="11" y="32" width="42" height="7" rx="3.5" fill="#B5643D"/>' + face(21, 42, 22, 10); } },
    tooth: { label: "Tooth", draw: function (g, c) {
      return '<path d="M14 15 Q14 4 24 6 Q32 9 40 6 Q50 4 50 15 Q50 27 46 37 L42 58 Q41 62 38 58 L34 45 Q32 41 30 45 L26 58 Q23 62 22 58 L18 37 Q14 27 14 15Z" fill="#FFFFFF" stroke="' + c + '" stroke-width="3" stroke-linejoin="round"/>' + face(19, 17, 26, 10.5, "#1A1A1A"); } },
    kettlebell: { label: "Kettlebell", draw: function (g, c, d) {
      return '<path d="M20 25 Q19 6 32 6 Q45 6 44 25" stroke="' + d + '" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="32" cy="40" r="21" fill="' + g + '"/>' + face(18, 34, 28, 11.5); } },
    bottle: { label: "Bottle", draw: function (g, c, d) {
      return '<rect x="34" y="4" width="11" height="3.5" rx="1.75" fill="#26262A"/><rect x="28" y="3" width="8" height="8" rx="2" fill="#26262A"/><rect x="25" y="10" width="14" height="9" rx="2" fill="' + d + '"/>' +
        '<rect x="15" y="18" width="34" height="43" rx="11" fill="' + g + '"/>' + face(20, 31, 24, 11); } },
    briefcase: { label: "Briefcase", draw: function (g, c, d) {
      return '<path d="M24 19 V12 Q24 9 27 9 H37 Q40 9 40 12 V19" stroke="' + d + '" stroke-width="4" fill="none"/><rect x="5" y="18" width="54" height="39" rx="9" fill="' + g + '"/>' +
        '<rect x="28.5" y="42" width="7" height="7" rx="1.5" fill="' + d + '"/>' + face(16, 26, 32, 11); } },
    helmet: { label: "Hard hat", draw: function (g, c, d) {
      return '<rect x="14" y="40" width="36" height="20" rx="9" fill="#F1E6D6"/>' + face(18, 45, 28, 10.5, "#1A1A1A") +
        '<path d="M8 38 Q8 12 32 12 Q56 12 56 38Z" fill="' + g + '"/><rect x="28.5" y="10" width="7" height="24" rx="3.5" fill="#fff" opacity=".3"/><rect x="3" y="35" width="58" height="7" rx="3.5" fill="' + d + '"/>'; } },
    flower: { label: "Flower", draw: function (g, c, d) {
      var p = "";
      for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3 - Math.PI / 2; p += '<circle cx="' + (32 + Math.cos(a) * 15).toFixed(1) + '" cy="' + (27 + Math.sin(a) * 15).toFixed(1) + '" r="10.5" fill="' + g + '"/>'; }
      return '<path d="M32 40 V62" stroke="#3F9F55" stroke-width="4" stroke-linecap="round"/><ellipse cx="40" cy="53" rx="7" ry="3.5" fill="#3F9F55" transform="rotate(-30 40 53)"/>' + p +
        '<circle cx="32" cy="27" r="13" fill="#FFD25A"/>' + face(21, 22.5, 22, 9.5, "#1A1A1A"); } },
    pizza: { label: "Pizza", draw: function (g, c, d) {
      return '<path d="M8 14 Q32 4 56 14 L34 60 Q32 64 30 60Z" fill="#F6C453" stroke-linejoin="round"/><path d="M7 13 Q32 2 57 13 L54.5 19 Q32 10 9.5 19Z" fill="#C98A2B"/>' +
        '<circle cx="23" cy="23" r="3.6" fill="' + c + '"/><circle cx="41.5" cy="23" r="3.6" fill="' + c + '"/><circle cx="32" cy="47" r="3.4" fill="' + c + '"/>' + face(21, 29, 22, 9.5, "#1A1A1A"); } },
    bicycle: { label: "Bicycle", draw: function (g, c, d) {
      return '<circle cx="14" cy="46" r="11" stroke="#1D1D20" stroke-width="3.5" fill="none"/><circle cx="50" cy="46" r="11" stroke="#1D1D20" stroke-width="3.5" fill="none"/><circle cx="14" cy="46" r="2.2" fill="#3A3A40"/><circle cx="50" cy="46" r="2.2" fill="#3A3A40"/>' +
        '<path d="M14 46 L26 28 M44 28 L50 46 M44 28 L42 19 L49 17" stroke="' + d + '" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><rect x="20" y="22" width="11" height="4.5" rx="2.2" fill="#26262A"/>' +
        '<path d="M26 28 L44 28 L32 46Z" fill="' + g + '" stroke="' + g + '" stroke-width="4" stroke-linejoin="round"/>' + face(25, 29, 18, 8.5); } },
    truck: { label: "Truck", draw: function (g, c, d) {
      return '<path d="M41 24 L52 24 Q55 24 57 27 L61 34 L61 45 Q61 47 59 47 L41 47Z" fill="' + d + '"/><path d="M44 27 L52 27 L56 34 L44 34Z" fill="#CFE3F5"/>' +
        '<rect x="3" y="13" width="40" height="34" rx="6" fill="' + g + '"/>' + wheel(14, 49, 7.5) + wheel(50, 49, 7.5) + face(9, 23, 28, 11.5); } },
    cat: { label: "Cat", draw: function (g, c, d) {
      return '<path d="M9 28 L13 4 L29 16Z M55 28 L51 4 L35 16Z" fill="' + g + '" stroke="' + g + '" stroke-width="3" stroke-linejoin="round"/><path d="M14 22 L15.5 10 L23 16Z M50 22 L48.5 10 L41 16Z" fill="#F7B6C2"/>' +
        '<circle cx="32" cy="37" r="23" fill="' + g + '"/><path d="M29.8 45 L34.2 45 L32 47.6Z" fill="#F28AA0"/><path d="M8 44 L20 46 M8 50 L20 48.5 M56 44 L44 46 M56 50 L44 48.5" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>' + face(16, 29, 32, 11.5); } },
    scissors: { label: "Scissors", draw: function (g, c, d) {
      return '<path d="M24 40 L41 5 L45 7 L31 41Z M40 40 L23 5 L19 7 L33 41Z" fill="#C9CED6"/><circle cx="19" cy="50" r="8.5" stroke="' + d + '" stroke-width="5" fill="none"/><circle cx="45" cy="50" r="8.5" stroke="' + d + '" stroke-width="5" fill="none"/>' +
        '<circle cx="32" cy="33" r="12.5" fill="' + g + '"/>' + face(22, 28.5, 20, 9); } },
    camera: { label: "Camera", draw: function (g, c, d) {
      return '<rect x="20" y="11" width="18" height="10" rx="3" fill="' + d + '"/><rect x="4" y="18" width="56" height="38" rx="10" fill="' + g + '"/><rect x="47" y="23" width="8" height="4" rx="2" fill="#FFE27A"/>' +
        '<circle cx="40" cy="41" r="12.5" fill="#1D1D20"/><circle cx="40" cy="41" r="7.5" fill="#3A4250"/><circle cx="37" cy="38" r="2.4" fill="#fff" opacity=".6"/>' + face(9, 24, 22, 10); } },
    laptop: { label: "Laptop", draw: function (g, c, d) {
      return '<rect x="9" y="9" width="46" height="34" rx="6" fill="' + g + '"/><path d="M3 45 L61 45 L57 54 Q56 56 54 56 L10 56 Q8 56 7 54Z" fill="' + d + '"/><rect x="25" y="47" width="14" height="2.5" rx="1.25" fill="#fff" opacity=".35"/>' + face(15, 19, 34, 13); } },
    paint: { label: "Paint tin", draw: function (g, c, d) {
      return '<path d="M12 24 Q32 1 52 24" stroke="#9AA0A8" stroke-width="2.6" fill="none"/><path d="M12 22 L52 22 L48 58 Q47 61 44 61 L20 61 Q17 61 16 58Z" fill="#ECEAE5"/>' +
        '<path d="M13.2 31 L50.8 31 L49.4 45 L14.6 45Z" fill="' + g + '"/><ellipse cx="32" cy="22" rx="20" ry="5" fill="' + g + '"/><path d="M44 23 V35 Q44 38 46.5 38 Q49 38 49 35 V24Z" fill="' + g + '"/>' + face(21, 33.5, 22, 9); } },
    toolbox: { label: "Toolbox", draw: function (g, c, d) {
      return '<path d="M22 20 V13 Q22 10 25 10 H39 Q42 10 42 13 V20" stroke="' + d + '" stroke-width="4" fill="none"/><rect x="4" y="28" width="56" height="31" rx="6" fill="' + g + '"/><rect x="4" y="19" width="56" height="12" rx="4" fill="' + d + '"/>' +
        '<rect x="28" y="26" width="8" height="7" rx="2" fill="#C9CED6"/>' + face(16, 38, 32, 11.5); } },
    book: { label: "Book", draw: function (g, c, d) {
      return '<rect x="10" y="9" width="46" height="50" rx="5" fill="' + d + '"/><rect x="13" y="11" width="41" height="45" rx="3" fill="#F6F3EC"/><rect x="8" y="7" width="44" height="47" rx="5" fill="' + g + '"/><rect x="8" y="7" width="7" height="47" rx="3" fill="#000" opacity=".14"/>' +
        '<path d="M40 52 V62 L43 59 L46 62 V52Z" fill="#E5484D"/>' + face(19, 23, 28, 11.5); } },
    heart: { label: "Heart", draw: function (g) {
      return '<path d="M32 58 C10 44 4 32 4 22 C4 12 12 6 20 6 C26 6 30 9 32 13 C34 9 38 6 44 6 C52 6 60 12 60 22 C60 32 54 44 32 58Z" fill="' + g + '"/><ellipse cx="15" cy="17" rx="3.5" ry="5.5" fill="#fff" opacity=".4" transform="rotate(-30 15 17)"/>' + face(18, 22, 28, 11.5); } },
    bag: { label: "Shopping bag", draw: function (g, c, d) {
      return '<path d="M22 22 V16 Q22 8 32 8 Q42 8 42 16 V22" stroke="' + d + '" stroke-width="3.6" fill="none" stroke-linecap="round"/><path d="M10 19 L54 19 L58 58 Q58 61 55 61 L9 61 Q6 61 6 58Z" fill="' + g + '"/>' + face(18, 32, 28, 11.5); } },
    burger: { label: "Burger", draw: function (g, c, d) {
      return '<rect x="8" y="44" width="48" height="13" rx="6.5" fill="#E2A04A"/><rect x="7" y="35" width="50" height="10" rx="5" fill="#6B3A22"/>' +
        '<path d="M8 34 L56 34 L51 40 L44 35.5 L36 41 L28 35.5 L20 40 L13 35.5Z" fill="' + g + '"/><path d="M6 31 Q10 36 14 31 Q18 36 22 31 Q26 36 30 31 Q34 36 38 31 Q42 36 46 31 Q50 36 54 31 Q58 36 58 31" stroke="#5FB95A" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        '<path d="M8 30 Q8 9 32 9 Q56 9 56 30Z" fill="#E9A54B"/><ellipse cx="22" cy="14" rx="1.6" ry="1" fill="#FFF4D6"/><ellipse cx="38" cy="13" rx="1.6" ry="1" fill="#FFF4D6"/><ellipse cx="46" cy="18" rx="1.6" ry="1" fill="#FFF4D6"/>' + face(20, 17, 24, 9.5); } },
    icecream: { label: "Ice cream", draw: function (g, c, d) {
      return '<path d="M18 33 L46 33 L32 62Z" fill="#E3B072"/><path d="M22 38 L39 52 M42 38 L25 52 M20 35 L44 35" stroke="#C99456" stroke-width="1.4"/>' +
        '<circle cx="32" cy="24" r="17" fill="' + g + '"/><path d="M19 34 Q19 40 22 40 Q25 40 25 35Z M38 35 Q38 42 41.5 42 Q45 42 44 34Z" fill="' + g + '"/><circle cx="32" cy="6" r="3.8" fill="#E5484D"/>' + face(20, 20, 24, 10.5); } },
    sun: { label: "Sun", draw: function (g, c, d) {
      var r = "";
      for (var i = 0; i < 8; i++) r += '<rect x="29.5" y="1" width="5" height="12" rx="2.5" fill="' + g + '" transform="rotate(' + i * 45 + ' 32 32)"/>';
      return r + '<circle cx="32" cy="32" r="18" fill="' + g + '"/>' + face(20, 27, 24, 10.5); } },
    key: { label: "Key", draw: function (g, c, d) {
      return '<rect x="30" y="28.5" width="31" height="7.5" rx="3" fill="' + d + '"/><rect x="46" y="35" width="4.5" height="8" rx="1.5" fill="' + d + '"/><rect x="54" y="35" width="4.5" height="5.5" rx="1.5" fill="' + d + '"/>' +
        '<circle cx="19" cy="32" r="16" fill="' + g + '"/>' + face(9, 27, 20, 10); } },
    shield: { label: "Shield", draw: function (g) {
      return '<path d="M32 4 L56 12 V30 Q56 50 32 60 Q8 50 8 30 V12Z" fill="' + g + '" stroke-linejoin="round"/><path d="M32 9 L51 15.5 V30 Q51 46 32 54.5Z" fill="#fff" opacity=".14"/>' + face(18, 24, 28, 11.5); } },
  };

  /* Punchier colour: lift the saturation of anything already colourful.
     Greys (the silver house robot) stay grey. */
  function vivid(col) {
    var x = hex(col).map(function (v) { return v / 255; });
    var mx = Math.max.apply(null, x), mn = Math.min.apply(null, x), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return col;
    var sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (sat < 0.25) return col;
    var h = mx === x[0] ? ((x[1] - x[2]) / d + (x[1] < x[2] ? 6 : 0)) : mx === x[1] ? (x[2] - x[0]) / d + 2 : (x[0] - x[1]) / d + 4;
    h /= 6; sat = Math.min(1, sat * 1.18 + 0.04); l = Math.min(0.6, Math.max(0.42, l));
    function f(t) { var q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, pp = 2 * l - q; t = (t + 1) % 1;
      return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; }
    return "#" + [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(function (v) { return ("0" + Math.round(v * 255).toString(16)).slice(-2); }).join("");
  }
  function svg(id, colour, cls) {
    var ch = C[id] || C.robot;
    var u = "hlc" + (++n), c = vivid(colour || "#3E7BEA");
    /* A clean outline round the whole silhouette, in a darker shade of the
       bot's own colour, like the edge of a sticker. It's vector, not a pixel
       effect: the same drawing is laid underneath, stroked thick with round
       joins, so the edge is smooth and sharp at any size (4K screens too)
       and follows ears, leaves and flames exactly. No box behind the face. */
    var edge = mix(c, "#000000", 0.62);
    var art = ch.draw(c, c, mix(c, "#000000", 0.3));
    var under = art.replace(/\sid="[^"]*"/g, "");
    return '<svg class="' + (cls || "hlr-ch") + '" viewBox="0 0 64 64" overflow="visible" shape-rendering="geometricPrecision" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<g class="hlc-edge" fill="' + edge + '" stroke="' + edge + '" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
      under.replace(/\s(fill|stroke)="(?!none")[^"]*"/g, "").replace(/\sopacity="[^"]*"/g, "").replace(/\sstyle="display:none"/g, ' style="display:none"') +
      "</g>" + art + "</svg>";
  }
  /* Each character's own colour, the one it wears in the bot shop and the
     picker: a burger is orange, a coffee cup brown. Anything not listed
     falls back to HarperLinks blue. */
  var NATURAL = {
    bean: "#3E7BEA", sprout: "#22C55E", flame: "#F97316", gem: "#8B5CF6", bubble: "#22C55E",
    star: "#EAB308", robot: "#3E7BEA", moto: "#EF4444", car: "#0EA5E9", drop: "#0EA5E9",
    bolt: "#3E7BEA", cup: "#8B5A2B", cupcake: "#EC4899", dog: "#B7791F", house: "#22C55E",
    plant: "#16A34A", tooth: "#94A3B8", kettlebell: "#475569", bottle: "#14B8A6",
    briefcase: "#6366F1", helmet: "#F59E0B", flower: "#A855F7", pizza: "#EF4444",
    bicycle: "#10B981", truck: "#3E7BEA", cat: "#F59E0B", scissors: "#EC4899",
    camera: "#EC4899", laptop: "#14B8A6", paint: "#F43F5E", toolbox: "#F97316",
    book: "#0EA5E9", heart: "#F43F5E", bag: "#8B5CF6", burger: "#F97316",
    icecream: "#F472B6", sun: "#F59E0B", key: "#CA8A04", shield: "#64748B",
  };
  window.HLChars = {
    natural: function (id) { return NATURAL[id] || "#3E7BEA"; },
    ids: Object.keys(C),
    label: function (id) { return (C[id] || C.robot).label; },
    svg: svg,
  };
})();
