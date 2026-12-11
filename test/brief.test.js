const test = require("node:test");
const assert = require("node:assert");
const { brief } = require("../src/brief");

test("short replies pass through untouched", () => {
  assert.strictEqual(brief("Yes, we can do that."), "Yes, we can do that.");
});
test("markdown is stripped for the little chat box", () => {
  assert.strictEqual(brief("**Harper** takes bookings.\n- Riley answers."), "Harper takes bookings. Riley answers.");
});
test("long replies keep whole sentences under the limit", () => {
  const long = "One two three four five. ".repeat(20);
  const out = brief(long, 45);
  assert.ok(out.split(/\s+/).length <= 45);
  assert.ok(out.endsWith("."));
});
test("a single huge sentence is cut and closed off", () => {
  const huge = Array.from({ length: 90 }, (_, i) => "word" + i).join(" ") + ".";
  const out = brief(huge, 45);
  assert.ok(out.split(/\s+/).length <= 45);
  assert.ok(out.endsWith("."));
});
