const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-fix-"));

const tenant = require("../src/tenant");
const employees = require("../src/employees");
const router = require("../src/router");
const voice = require("../src/voice");

test("a customer question reaches Riley", () => {
  tenant.run("fix-a", () => {
    employees.activateSafeDefaults();
    const r = router.route("a customer asked about our prices");
    assert.equal(r.employee, "support", r.why);
  });
});

test("an account nobody has set up has the whole team on, in Supervised", () => {
  tenant.run("fix-b", () => {
    for (const e of employees.getEmployees()) {
      assert.equal(e.enabled, true, e.id);
      assert.equal(e.mode, "supervised", e.id);
    }
  });
});

test("a paused Harper doesn't answer the phone", () => {
  const store = require("../src/store");
  const auth = require("../src/auth");
  const o = auth.createUser({ email: "owner@fixc.test", name: "Fix C", password: "fixc-pass-123", role: "customer", accountId: "fix-c" });
  auth.setPlan(o.id, { plan: "business" });   // the receptionist needs Professional and up
  const line = { accountId: "fix-c", number: "+61400000001", forwardTo: "" };
  tenant.run(tenant.MAIN, () => store.saveCol("phone-lines", [line]));
  const on = voice.incomingTwiml({ base: "https://x.test", to: line.number, callSid: "CA1" });
  assert.match(on, /ConversationRelay/, "Harper on: she picks up");
  tenant.run("fix-c", () => employees.updateEmployee("receptionist", { enabled: false }));
  const off = voice.incomingTwiml({ base: "https://x.test", to: line.number, callSid: "CA2" });
  assert.doesNotMatch(off, /ConversationRelay/, "Harper paused: she must not pick up");
  assert.match(off, /Nobody can take your call/);
});
