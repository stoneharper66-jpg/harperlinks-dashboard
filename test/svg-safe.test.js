// The chat-character cleaner is the wall between AI/owner-supplied SVG and
// customers' public websites. Anything that can run code must not survive.
const test = require("node:test");
const assert = require("node:assert");
const { clean } = require("../src/svg-safe");

const ok = '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="url(#g)"/></svg>';

test("keeps plain drawing", () => {
  const out = clean(ok);
  assert.match(out, /<circle cx="32" cy="32" r="20" fill="url\(#g\)"\/>/);
});

test("strips scripts, handlers, links and foreign content", () => {
  const bad = '<svg viewBox="0 0 64 64" onload="alert(1)"><script>alert(1)</script>' +
    '<rect x="1" y="1" width="9" height="9" onclick="alert(2)" fill="red"/>' +
    '<a href="javascript:alert(3)"><circle r="3"/></a>' +
    '<foreignObject><iframe src="https://evil"></iframe></foreignObject>' +
    '<image href="https://evil/x.png"/><use href="https://evil#x"/>' +
    '<style>*{background:url(https://evil)}</style>' +
    '<path d="M0 0" fill="url(https://evil/x)" style="x"/></svg>';
  const out = clean(bad);
  for (const x of ["script", "onload", "onclick", "javascript", "href", "foreignObject", "iframe", "image", "use", "style", "evil", "alert"]) {
    assert.ok(!out.toLowerCase().includes(x.toLowerCase()), x + " survived: " + out);
  }
  assert.match(out, /<rect x="1" y="1" width="9" height="9" fill="red"\/>/);
});

test("rejects non-svg and empty drawings", () => {
  assert.strictEqual(clean("hello"), null);
  assert.strictEqual(clean("<svg><g></g></svg>"), null);
});

test("entity and encoding tricks don't get through", () => {
  const out = clean('<svg><rect width="5" height="5" fill="&#106;avascript:x"/><circle r="2" fill="u&#114;l(x)"/></svg>');
  assert.ok(!/&|javascript/.test(out));
});
