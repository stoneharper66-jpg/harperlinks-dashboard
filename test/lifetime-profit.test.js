const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-profit-"));
const tenant = require("../src/tenant");
const budget = require("../src/budget");
const auth = require("../src/auth");

test("each Stripe invoice is counted once, and every payment is kept", async () => {
  const u = await auth.createUser({ email: "p@x.test", name: "P", password: "longpassword123", accountId: "payacct" });
  auth.recordPayment(u.id, 100, "in_a");
  auth.recordPayment(u.id, 100, "in_a"); // Stripe retry
  auth.recordPayment(u.id, 150, "in_b");
  const pays = auth.getUsers().find((x) => x.id === u.id).payments;
  assert.deepStrictEqual(pays.map((p) => p.aud), [100, 150]);
});

test("lifetime AI cost keeps adding up past what the ledger keeps", () => {
  tenant.run("profitacct", () => {
    const start = budget.lifetime().total;
    for (let i = 0; i < 3; i++) budget.record("claude.message", 1);
    const after = budget.lifetime().total;
    assert.ok(after > start, "every recorded cost adds to the lifetime total");
  });
});
