const test = require("node:test");
const assert = require("node:assert");
const tenant = require("../src/tenant");
const work = require("../src/work");

test("a running teammate shows on their page, then clears", async () => {
  await tenant.run(tenant.MAIN, async () => {
    let seen;
    await work.during("web", "Building your site", async () => { seen = work.now(); });
    assert.strictEqual(seen.website.employee, "web");
    assert.strictEqual(seen.website.label, "Building your site");
    assert.ok(!work.now().website);
  });
});

test("unknown teammates and other accounts never show", async () => {
  const done = work.start("nobody", "x");
  done();
  await tenant.run(tenant.MAIN, async () => {
    const stop = work.start("sales", "Following up");
    await tenant.run("acct_other", async () => { assert.ok(!work.now().crm); });
    assert.strictEqual(work.now().crm.employee, "sales");
    stop();
  });
});
