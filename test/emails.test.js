const test = require("node:test");
const assert = require("node:assert");
const { acceptance } = require("../src/emails");

test("You're in email: client number, launch price, business, and a safe personal note", () => {
  const m = acceptance({ name: "Bea Harper", clientNo: "HL-007", percent: 50, business: "Bea's Paws", note: "<b>hi</b>" });
  assert.match(m.subject, /HL-007/);
  assert.match(m.html, /You're in, Bea\./);
  assert.match(m.html, /50% off for life/);
  assert.match(m.html, /Bea&#39;s Paws/);
  assert.ok(m.html.includes("&lt;b&gt;hi&lt;/b&gt;"), "the note is escaped, never raw HTML");
  assert.match(m.text, /HL-007/);
  const plain = acceptance({ name: "", clientNo: "HL-008", percent: 0 });
  assert.match(plain.html, /You're in, there\./);
  assert.ok(!/% off for life/.test(plain.html));
});

test("Harper's welcome email: says who Harper is, the client number, and what happens next", () => {
  const { welcome } = require("../src/emails");
  const m = welcome({ name: "Bea Harper", clientNo: "HL-007", percent: 30, business: "Bea's Paws" });
  assert.match(m.subject, /HL-007/);
  assert.match(m.html, /Hi Bea, we got your application\./);
  assert.match(m.html, /I'm Harper/);
  assert.match(m.html, /30% off held for you/);
  assert.match(m.text, /What happens now/);
});
