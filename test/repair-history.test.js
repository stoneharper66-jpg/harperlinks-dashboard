const test = require("node:test");
const assert = require("node:assert");
const { repairHistory } = require("../src/engine");

test("an unanswered tool call no longer breaks the thread", () => {
  const h = [
    { role: "user", content: "make a video" },
    { role: "assistant", content: [{ type: "text", text: "On it" }, { type: "tool_use", id: "a", name: "x", input: {} }, { type: "tool_use", id: "b", name: "y", input: {} }] },
    { role: "user", content: "hello?" },
    { role: "assistant", content: [{ type: "tool_use", id: "c", name: "x", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "c", content: "ok" }, { type: "tool_result", tool_use_id: "zz", content: "stray" }] },
    { role: "assistant", content: [{ type: "text", text: "done" }] },
  ];
  repairHistory(h);
  assert.deepEqual(h[1].content, [{ type: "text", text: "On it" }]);
  assert.equal(h[4].content.length, 1);
  for (let i = 1; i < h.length; i++) assert.notEqual(h[i].role, h[i - 1].role);
});

test("a message left empty by the repair is removed and roles still alternate", () => {
  const h = [
    { role: "user", content: "hi" },
    { role: "assistant", content: [{ type: "tool_use", id: "a", name: "x", input: {} }] },
    { role: "user", content: "again" },
  ];
  repairHistory(h);
  assert.equal(h.length, 1);
  assert.equal(h[0].role, "user");
});
