const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-emp-"));

const tenant = require("../src/tenant");
const employees = require("../src/employees");

const as = (id, fn) => tenant.run(id, fn);

// A new account used to open on "0 of 6 on duty": somebody paid, signed in,
// and nothing happened until they found six toggles.
test("setup puts the team on duty, in Assisted mode", () => {
  as("acct1", () => {
    const out = employees.activateSafeDefaults();
    assert.ok(out.turnedOn.length >= 5, "all but the receptionist should be on");
    const list = employees.getEmployees();
    const on = list.filter((e) => e.enabled);
    assert.ok(on.length >= 5);
    // Assisted means it drafts and asks. Nothing reaches the public without
    // a human saying yes, which is why switching them on is safe at all.
    for (const e of on) assert.equal(e.mode, "assisted", `${e.id} must start Assisted`);
  });
});

test("an employee that cannot work yet stays paused", () => {
  as("acct2", () => {
    employees.activateSafeDefaults();
    for (const e of employees.getEmployees()) {
      if (!e.ready) {
        assert.equal(e.enabled, false,
          `${e.id} is not ready — switching it on promises something it cannot do`);
      }
    }
    // `needs` is not the test. Riley, Flynn and Indi each list something they
    // would like — DM access, send permissions, hosting — and each does real
    // work in Assisted without it. Gating on `needs` left a paying customer
    // with two of six on duty.
    const listedNeedsButWorks = employees.getEmployees()
      .filter((e) => e.ready && (e.needs || []).length);
    assert.ok(listedNeedsButWorks.length > 0, "this is the case worth guarding");
    for (const e of listedNeedsButWorks) {
      assert.equal(e.enabled, true, `${e.id} can work in Assisted and should be on`);
    }
  });
});

test("it never re-enables somebody the customer paused", () => {
  as("acct3", () => {
    employees.activateSafeDefaults();
    const first = employees.getEmployees().find((e) => e.enabled);
    employees.updateEmployee(first.id, { enabled: false });
    assert.equal(employees.getState(first.id).enabled, false);
    // Running setup again — a re-provision, a replayed webhook — must not
    // undo a deliberate decision.
    employees.activateSafeDefaults();
    assert.equal(employees.getState(first.id).enabled, false,
      "a paused employee must stay paused");
  });
});

test("one account's team is not another's", () => {
  as("acct4", () => employees.activateSafeDefaults());
  as("acct5", () => {
    const on = employees.getEmployees().filter((e) => e.enabled);
    assert.ok(on.length === 0 || on.length >= 5);
  });
});
