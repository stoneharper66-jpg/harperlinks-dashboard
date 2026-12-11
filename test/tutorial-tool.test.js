const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-tut-"));
const { makeHandlers, toolSchemas } = require("../src/tools");

test("open_page can start the guided tutorial", () => {
  const out = makeHandlers().open_page({ page: "overview", start_tutorial: true });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.action.type, "navigate");
  assert.strictEqual(out.action.tutorial, true);
});
test("a plain open_page does not start it", () => {
  const out = makeHandlers().open_page({ page: "settings" });
  assert.strictEqual(out.action.tutorial, false);
});
test("the tool tells the model it can", () => {
  const schema = toolSchemas.find((t) => t.name === "open_page");
  assert.ok(schema.input_schema.properties.start_tutorial);
});
