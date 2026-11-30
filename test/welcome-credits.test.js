// Credits used to arrive only with a paid Stripe invoice. That left two
// holes, and between them they covered every customer HarperLinks actually
// has: an account set up by hand at a seminar got nothing, and a 7-day trial
// invoices $0, which grants nothing either. Both opened the dashboard to
// "you're out of credits — content, images and website edits are paused".

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-welcome-"));
process.env.HARPERLINKS_DATA_DIR = TMP;

const tenant = require("../src/tenant");
const ledger = require("../src/credits/ledger");
const catalog = require("../src/credits/catalog");

const as = (acc, fn) => tenant.run(acc, fn);

// Every grant goes through an async lock, so each one has to be awaited.

test("a new account can actually use the product on day one", async () => {
  await as("florist", async () => {
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "florist" });
    assert.equal(ledger.balance(), catalog.plan("starter").monthlyCredits);
  });
});

test("running setup twice doesn't hand out two months", async () => {
  await as("florist", async () => {
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "florist" });
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "florist" });
    assert.equal(ledger.balance(), catalog.plan("starter").monthlyCredits);
  });
});

test("the first paid invoice still grants its own month on top", async () => {
  await as("salon", async () => {
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "salon" });
    await ledger.grantPlanCredits({ planId: "starter", invoiceId: "in_first" });
    assert.equal(ledger.balance(), catalog.plan("starter").monthlyCredits * 2,
      "the welcome month and the paid month are different grants");
  });
});

test("each plan starts you with its own allowance", async () => {
  for (const [i, id] of Object.keys(catalog.PLANS).entries()) {
    await as(`plan-test-${i}`, async () => {
      await ledger.grantWelcomeCredits({ planId: id, accountId: `plan-test-${i}` });
      assert.equal(ledger.balance(), catalog.plan(id).monthlyCredits, id);
    });
  }
});

test("one account's welcome credits are not another's", async () => {
  await as("cafe", async () => {
    assert.equal(ledger.balance(), 0, "nothing granted here yet");
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "cafe" });
  });
  as("builder", () => {
    assert.equal(ledger.balance(), 0, "the cafe's grant stayed with the cafe");
  });
});
