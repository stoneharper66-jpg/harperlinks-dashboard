// Website orders (src/site-requests.js): the customer pays, HQ gets a build
// prompt the customer never sees, HQ marks it delivered with a live link.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-siteorders-"));
process.env.HL_DEV_PAY = "1";
delete process.env.RAILWAY_ENVIRONMENT;

const offer = require("../src/site-offer");
const sr = require("../src/site-requests");
const hook = require("../src/stripe-hook");

const user = { id: "u1", accountId: "acct_test1", email: "owner@example.com" };
const body = {
  business: { name: "Perth Mobile Mechanics", what: "Mobile car servicing at your home or work.", phone: "0412 345 678" },
  pages: ["Home", "About", "Services", "Contact", "Gallery", "Reviews", "Book online"],
  addons: ["booking", "seo", "not-a-real-addon"],
  requests: "A page per suburb.",
};

test("the price is worked out on the server from what was picked", () => {
  const q = offer.quote(body.pages, ["booking", "seo", "bogus"]);
  assert.strictEqual(q.totalAUD, offer.BASE.priceAUD + 2 * offer.EXTRA_PAGE_AUD + offer.addon("booking").priceAUD + offer.addon("seo").priceAUD);
  assert.ok(!q.lines.some((l) => l.id === "bogus"));
});

test("missing basics are refused before anything is saved", async () => {
  const out = await sr.create({ user, body: { business: { name: "" } }, origin: "http://x" });
  assert.strictEqual(out.ok, false);
  assert.match(out.error, /business name/);
});

test("order → pay → HQ prompt → delivered", async () => {
  const out = await sr.create({ user, body, origin: "http://localhost:4799" });
  assert.ok(out.ok, out.error);
  assert.match(out.url, /\/api\/dev\/site-pay\//);

  let mine = sr.mine(user.accountId);
  assert.strictEqual(mine.status, "awaiting_payment");
  assert.deepStrictEqual(mine.form.addons, ["booking", "seo"], "unknown add-ons dropped");
  assert.ok(!("buildPrompt" in mine), "customer never sees the prompt");

  // Stripe says paid, through the real signed webhook path
  const crypto = require("node:crypto");
  const secret = "whsec_test";
  const raw = JSON.stringify({ type: "checkout.session.completed", data: { object: {
    metadata: { site_request: out.id }, payment_status: "paid", amount_total: 100 * out.totalAUD } } });
  const ts = Math.floor(Date.now() / 1000);
  const sig = `t=${ts},v1=${crypto.createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex")}`;
  const res = await hook.handle(raw, sig, secret);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.result.ok);
  const again = await hook.handle(raw, sig, secret);
  assert.ok(again.body.result.already, "Stripe retrying is a no-op");

  mine = sr.mine(user.accountId);
  assert.strictEqual(mine.status, "paid");

  const hq = sr.hqList().find((x) => x.id === out.id);
  assert.match(hq.buildPrompt, /Perth Mobile Mechanics/);
  assert.match(hq.buildPrompt, /data-account="acct_test1"/, "prompt carries their chat bot embed");
  assert.match(hq.buildPrompt, /A page per suburb/);

  assert.strictEqual(sr.hqUpdate(out.id, { status: "delivered" }).ok, false, "needs a live link first");
  assert.strictEqual(sr.hqUpdate(out.id, { liveUrl: "javascript:alert(1)" }).ok, false, "only http(s) links");
  const done = sr.hqUpdate(out.id, { status: "delivered", liveUrl: "https://example.com", repoUrl: "https://github.com/a/b" });
  assert.ok(done.ok);
  mine = sr.mine(user.accountId);
  assert.strictEqual(mine.status, "delivered");
  assert.strictEqual(mine.liveUrl, "https://example.com");
});

test("unpaid Stripe sessions don't mark an order paid", async () => {
  const out = await sr.create({ user: { ...user, accountId: "acct_test2" }, body, origin: "http://x" });
  const r = sr.fromStripe({ metadata: { site_request: out.id }, payment_status: "unpaid" });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(sr.mine("acct_test2").status, "awaiting_payment");
});

test("paying clears the half-filled order form saved on the account", async () => {
  const store = require("../src/store");
  const tenant = require("../src/tenant");
  const who = { id: "u2", accountId: "draft-co", email: "draft@example.com" };
  tenant.run(who.accountId, () => store.saveCol("siteDraft", { step: 3, business: { name: "Draft Co" } }));
  const out = await sr.create({ user: who, body, origin: "http://localhost:4799" });
  assert.ok(out.ok, out.error);
  assert.ok(tenant.run(who.accountId, () => store.getCol("siteDraft", null)), "draft kept until paid");
  sr.markPaid(out.id, {});
  assert.strictEqual(tenant.run(who.accountId, () => store.getCol("siteDraft", null)), null);
});
